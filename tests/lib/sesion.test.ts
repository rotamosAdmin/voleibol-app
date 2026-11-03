import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, vi } from 'vitest'
import {
  crearSesion,
  destruirSesion,
  obtenerSesionActual,
  obtenerUsuarioActual,
  buscarSesionPorToken,
  resolverSesion,
  NOMBRE_COOKIE_SESION,
} from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { accionConSesion, lecturaConPermiso } from '@/lib/actions/accion'
import { ERROR_SESION_CADUCADA } from '@/lib/actions/erroresBD'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { GET as obtenerEscudo } from '@/app/api/escudos/[proveedor]/[clubIdExterno]/route'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { crearPerfilDePrueba as crearPerfilDePruebaBase } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// crearSesion() no depende de que cookies().set() tenga efecto observable (el
// mock de tests/setup/mockNextHeaders.ts lo ignora), así que se llama fuera
// de almacenCookiePeticion.run(); destruirSesion()/obtenerUsuarioActual() sí
// necesitan la cookie en el almacén para leerla.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

function crearPerfilDePrueba(prefijo: string, opciones: { activo?: boolean } = {}): Promise<string> {
  return crearPerfilDePruebaBase(`${prefijo}-${randomUUID()}@test.local`, opciones).then((id) => limpieza.usuario(id))
}

function conCookie<T>(token: string, fn: () => Promise<T>): Promise<T> {
  return almacenCookiePeticion.run(`${NOMBRE_COOKIE_SESION}=${token}`, fn)
}

/** Sesión con `creado_en` y `expira_en` relativos a ahora (intervalos de Postgres). */
async function sembrarSesion(perfilId: string, creadaHace: string, expiraDentroDe: string): Promise<string> {
  const tokenHash = hashToken(randomUUID())
  await conTransaccionPropietario((client) =>
    client.query(
      `insert into sesiones_autenticacion (token_hash, usuario_id, creado_en, expira_en)
       values ($1, $2, now() - $3::interval, now() + $4::interval)`,
      [tokenHash, perfilId, creadaHace, expiraDentroDe]
    )
  )
  return tokenHash
}

/** Días que le quedan a la sesión, con un decimal. */
async function diasHastaCaducar(tokenHash: string): Promise<number> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ dias: string }>(
      `select round((extract(epoch from expira_en - now()) / 86400)::numeric, 1)::text as dias
         from sesiones_autenticacion where token_hash = $1`,
      [tokenHash]
    )
    return Number(rows[0].dias)
  })
}

async function expiraEn(tokenHash: string): Promise<string> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ expira_en: string }>(
      'select expira_en::text from sesiones_autenticacion where token_hash = $1',
      [tokenHash]
    )
    return rows[0].expira_en
  })
}

const renovar = (tokenHash: string) => conTransaccionSistema((client) => resolverSesion(client, tokenHash, true))

describe('crearSesion / buscarSesionPorToken / destruirSesion', () => {
  it('crea una sesión válida, la resuelve por cookie y por hash, y la destruye', async () => {
    const perfilId = await crearPerfilDePrueba('sesion')

    const token = await crearSesion(perfilId)

    expect(await buscarSesionPorToken(hashToken(token))).toBe(perfilId)

    const usuarioActual = await almacenCookiePeticion.run(`${NOMBRE_COOKIE_SESION}=${token}`, () =>
      obtenerUsuarioActual()
    )
    expect(usuarioActual).toBe(perfilId)

    await almacenCookiePeticion.run(`${NOMBRE_COOKIE_SESION}=${token}`, () => destruirSesion())

    expect(await buscarSesionPorToken(hashToken(token))).toBeNull()
  })

  it('sin cookie, obtenerUsuarioActual() devuelve null', async () => {
    const usuarioActual = await almacenCookiePeticion.run('', () => obtenerUsuarioActual())
    expect(usuarioActual).toBeNull()
  })

  it('una sesión expirada no se resuelve', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-expirada')
    const tokenHash = hashToken(randomUUID())

    await conTransaccionPropietario(async (client) => {
      await client.query(
        `insert into sesiones_autenticacion (token_hash, usuario_id, expira_en)
         values ($1, $2, now() - interval '1 day')`,
        [tokenHash, perfilId]
      )
    })

    expect(await buscarSesionPorToken(tokenHash)).toBeNull()
  })
})

// Techdebt #1042: el estado de la cuenta se comprueba en el servidor de cada
// acción y ruta API, no solo en proxy.ts.
describe('estado de la cuenta en obtenerUsuarioActual', () => {
  it('una cuenta desactivada no tiene usuario actual, ni acción, ni lectura, ni ruta API', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-desactivada', { activo: false })
    const token = await crearSesion(perfilId)
    const fn = vi.fn(async () => ({ ok: true as const }))

    expect(await conCookie(token, () => obtenerUsuarioActual())).toBeNull()
    expect(await conCookie(token, () => accionConSesion(fn, { contexto: 'test' }))).toEqual({ ok: false, error: ERROR_SESION_CADUCADA })
    expect(await conCookie(token, () => lecturaConPermiso<{ ok: true } | string>(async () => true, fn, 'sin acceso'))).toBe('sin acceso')
    const respuesta = await conCookie(token, () =>
      obtenerEscudo(new Request('http://localhost/api/escudos/fmvb/21.png'), { params: Promise.resolve({ proveedor: 'fmvb', clubIdExterno: '21' }) })
    )
    expect(respuesta.status).toBe(401)
    expect(fn).not.toHaveBeenCalled()
  })

  it('una cuenta con la contraseña temporal pendiente tampoco; su sesión sí se ve en obtenerSesionActual', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-temporal')
    await conTransaccionPropietario((client) => client.query('update usuarios set debe_cambiar_contrasena = true where id = $1', [perfilId]))
    const token = await crearSesion(perfilId)
    const fn = vi.fn(async () => ({ ok: true as const }))

    expect(await conCookie(token, () => obtenerUsuarioActual())).toBeNull()
    expect(await conCookie(token, () => accionConSesion(fn, { contexto: 'test' }))).toEqual({ ok: false, error: ERROR_SESION_CADUCADA })
    expect(fn).not.toHaveBeenCalled()
    expect(await conCookie(token, () => obtenerSesionActual())).toEqual({ usuarioId: perfilId, activo: true, debeCambiarContrasena: true })
  })
})

describe('caducidad por inactividad', () => {
  it('una sesión nueva caduca a los 14 días', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-nueva')
    const token = await crearSesion(perfilId)
    expect(await diasHastaCaducar(hashToken(token))).toBe(14)
  })

  it('usarla renueva los 14 días, como mucho una vez al día', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-renovada')
    const sinUsarDosDias = await sembrarSesion(perfilId, '2 days', '12 days')
    const renovadaHaceUnaHora = await sembrarSesion(perfilId, '1 hour', '13 days 23 hours')
    const antes = await expiraEn(renovadaHaceUnaHora)

    await renovar(sinUsarDosDias)
    await renovar(renovadaHaceUnaHora)

    expect(await diasHastaCaducar(sinUsarDosDias)).toBe(14)
    expect(await expiraEn(renovadaHaceUnaHora)).toBe(antes)
  })

  it('no pasa de 90 días desde que se abrió, aunque se use a diario', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-maxima')
    const tokenHash = await sembrarSesion(perfilId, '85 days', '3 days')

    expect(await renovar(tokenHash)).not.toBeNull()
    expect(await diasHastaCaducar(tokenHash)).toBe(5)
  })

  it('una sesión sin usar 14 días ya no vale', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-inactiva')
    const tokenHash = await sembrarSesion(perfilId, '20 days', '-1 minute')
    expect(await renovar(tokenHash)).toBeNull()
  })
})
