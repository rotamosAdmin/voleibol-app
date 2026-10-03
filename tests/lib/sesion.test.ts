import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  crearSesion,
  destruirSesion,
  obtenerUsuarioActual,
  buscarSesionPorToken,
  NOMBRE_COOKIE_SESION,
} from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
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

function crearPerfilDePrueba(prefijo: string): Promise<string> {
  return crearPerfilDePruebaBase(`${prefijo}-${randomUUID()}@test.local`).then((id) => limpieza.usuario(id))
}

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
