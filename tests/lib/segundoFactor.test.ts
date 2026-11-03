import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest'
import { iniciarSesion, restablecerContrasena, verificarSegundoFactor } from '@/lib/actions/auth'
import { activarSegundoFactor, desactivarSegundoFactorPropio, prepararSegundoFactor, regenerarCodigosSegundoFactor } from '@/lib/actions/segundoFactor'
import { quitarSegundoFactorPersona } from '@/app/admin/personas/cuentaPersonaActions'
import {
  comprobarCodigoSegundoFactor,
  confirmarAltaSegundoFactor,
  debeConfigurarSegundoFactor,
  estadoSegundoFactor,
  prepararAltaSegundoFactor,
} from '@/lib/auth/segundoFactor'
import { NOMBRE_COOKIE_VERIFICACION } from '@/lib/auth/verificacionPendiente'
import { codigoTotp, pasoDe } from '@/lib/auth/totp'
import { crearSesion } from '@/lib/auth/sesion'
import { crearToken } from '@/lib/auth/tokens'
import { hashContrasena } from '@/lib/auth/contrasena'
import { hashToken } from '@/lib/auth/tokenHash'
import { FALLOS_LOGIN_POR_CUENTA } from '@/lib/auth/limiteIntentos'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { sembrarHashDePrueba } from '../setup/credencialesDePrueba'

// Techdebt #1056: verificación en dos pasos (TOTP) — alta, códigos de un
// solo uso, login en dos pasos con el límite de intentos del login, y quitarla
// desde Admin › Personas (auditado).

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Una IP distinta en cada test, como en tests/lib/authActions.test.ts: los
// fallos de un test no cuentan en otro. afterEach borra sus intentos.
const peticion = vi.hoisted(() => ({ ip: '' }))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
  ipYUserAgentActuales: async () => ({ ip: peticion.ip, userAgent: 'Navegador de prueba' }),
}))

const CONTRASENA = 'Correcta1234!'
let hashCorrecta = ''
const claveAnterior = process.env.TOTP_CLAVE_CIFRADO

beforeAll(async () => {
  process.env.TOTP_CLAVE_CIFRADO = 'c'.repeat(64)
  hashCorrecta = await hashContrasena(CONTRASENA)
})
afterAll(() => {
  process.env.TOTP_CLAVE_CIFRADO = claveAnterior
})
beforeEach(() => {
  peticion.ip = `ip-prueba-${randomUUID()}`
})
afterEach(async () => {
  await conTransaccionPropietario((client) => client.query('delete from intentos_acceso where ip_hash = $1', [hashToken(`ip:${peticion.ip}`)]))
})

type Rol = NonNullable<Parameters<typeof crearPerfilDePrueba>[1]>['rol']

async function crearCuenta(rol: Rol = 'entrenador'): Promise<{ id: string; email: string; personaId: string }> {
  const email = `segundo-factor-${randomUUID()}@test.local`
  const id = limpieza.usuario(await crearPerfilDePrueba(email, { rol }))
  const personaId = await conTransaccionPropietario(async (client) => {
    await sembrarHashDePrueba(client, id, hashCorrecta)
    // Sin acuse pendiente no importa aquí: las acciones no lo miran.
    const { rows } = await client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [id])
    return rows[0].persona_id
  })
  return { id, email, personaId }
}

/** El código de la app `pasos` pasos después del actual (el actual ya lo gasta el alta). */
const codigo = (secreto: string, pasos = 1) => codigoTotp(secreto, pasoDe(Date.now()) + pasos)

/** Activa la verificación con el código del paso actual, que devuelve: ese y los anteriores ya no valen. */
async function activar(usuarioId: string): Promise<{ secreto: string; codigos: string[]; paso: number }> {
  const secreto = (await conTransaccionSistema((c) => prepararAltaSegundoFactor(c, usuarioId)))!
  const paso = pasoDe(Date.now())
  const codigos = (await conTransaccionSistema((c) => confirmarAltaSegundoFactor(c, usuarioId, codigoTotp(secreto, paso))))!
  return { secreto, codigos, paso }
}

const comprobar = (usuarioId: string, valor: string) => conTransaccionSistema((c) => comprobarCodigoSegundoFactor(c, usuarioId, valor))

async function comoSesion<T>(usuarioId: string, fn: () => Promise<T>): Promise<T> {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), fn)
}

async function conLoginAMedias<T>(usuarioId: string, fn: () => Promise<T>): Promise<T> {
  const token = await crearToken(usuarioId, 'segundo_factor')
  return almacenCookiePeticion.run(`${NOMBRE_COOKIE_VERIFICACION}=1.${token}`, fn)
}

async function sesionesDe(usuarioId: string): Promise<number> {
  return conTransaccionPropietario(async (c) => {
    const { rows } = await c.query<{ n: number }>('select count(*)::int as n from sesiones_autenticacion where usuario_id = $1', [usuarioId])
    return rows[0].n
  })
}

describe('alta y códigos', () => {
  it('el alta se confirma con el primer código y da 10 códigos de recuperación', async () => {
    const { id } = await crearCuenta()
    const secreto = (await conTransaccionSistema((c) => prepararAltaSegundoFactor(c, id)))!
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ activo: false })

    expect(await conTransaccionSistema((c) => confirmarAltaSegundoFactor(c, id, '000000'))).toBeNull()
    const codigos = await conTransaccionSistema((c) => confirmarAltaSegundoFactor(c, id, codigo(secreto, 0)))

    expect(codigos).toHaveLength(10)
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toEqual({ activo: true, obligatorio: false, codigosRestantes: 10 })
    // Activada, un alta nueva no la pisa.
    expect(await conTransaccionSistema((c) => prepararAltaSegundoFactor(c, id))).toBeNull()
  })

  it('el secreto se guarda cifrado y los códigos de recuperación, solo su hash', async () => {
    const { id } = await crearCuenta()
    const { secreto, codigos } = await activar(id)

    const fila = await conTransaccionPropietario(async (c) => {
      const { rows } = await c.query('select totp_secreto_cifrado, totp_codigos_recuperacion from credenciales_usuario where usuario_id = $1', [id])
      return rows[0]
    })
    expect(fila.totp_secreto_cifrado).toMatch(/^v1:/)
    expect(JSON.stringify(fila)).not.toContain(secreto)
    for (const c of codigos) expect(JSON.stringify(fila)).not.toContain(c)
  })

  it('la cuenta no lee sus propias columnas TOTP: solo el camino de sistema', async () => {
    const { id } = await crearCuenta()
    await activar(id)
    const filas = await conTransaccion(async (c) => (await c.query('select totp_secreto_cifrado from credenciales_usuario where usuario_id = $1', [id])).rows, id)
    expect(filas).toEqual([])
  })

  it('un código de la app vale una sola vez, y no uno ya usado ni anterior', async () => {
    const { id } = await crearCuenta()
    const { secreto, paso } = await activar(id)
    const siguiente = codigoTotp(secreto, paso + 1)

    expect(await comprobar(id, codigoTotp(secreto, paso))).toBe(false)
    expect(await comprobar(id, codigoTotp(secreto, paso - 1))).toBe(false)
    expect(await comprobar(id, siguiente)).toBe(true)
    expect(await comprobar(id, siguiente)).toBe(false)
  })

  it('un código de recuperación vale una vez, escrito como sea', async () => {
    const { id } = await crearCuenta()
    const { codigos } = await activar(id)

    expect(await comprobar(id, codigos[0].toUpperCase().replace('-', ' '))).toBe(true)
    expect(await comprobar(id, codigos[0])).toBe(false)
    expect(await comprobar(id, 'aaaaa-bbbbb')).toBe(false)
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ codigosRestantes: 9 })
  })

  it('es obligatoria para los roles de gestión: sin activar, hay que configurarla', async () => {
    const gestion = await crearCuenta('secretaria')
    const entrenador = await crearCuenta('entrenador')

    expect(await conTransaccionSistema((c) => debeConfigurarSegundoFactor(c, gestion.id))).toBe(true)
    expect(await conTransaccionSistema((c) => debeConfigurarSegundoFactor(c, entrenador.id))).toBe(false)
    await activar(gestion.id)
    expect(await conTransaccionSistema((c) => debeConfigurarSegundoFactor(c, gestion.id))).toBe(false)
  })
})

describe('login en dos pasos', () => {
  it('sin la verificación, la contraseña abre la sesión', async () => {
    const { id, email } = await crearCuenta()
    expect(await iniciarSesion(email, CONTRASENA)).toEqual({ ok: true, segundoFactor: false })
    expect(await sesionesDe(id)).toBe(1)
  })

  it('con la verificación, la contraseña no abre sesión: deja el login a medias', async () => {
    const { id, email } = await crearCuenta()
    await activar(id)

    expect(await iniciarSesion(email, CONTRASENA)).toEqual({ ok: true, segundoFactor: true })
    expect(await sesionesDe(id)).toBe(0)
    const pendientes = await conTransaccionPropietario(async (c) => {
      const { rows } = await c.query<{ n: number }>(
        `select count(*)::int as n from tokens_credencial where usuario_id = $1 and tipo = 'segundo_factor' and usado_en is null and expira_en <= now() + interval '10 minutes'`,
        [id]
      )
      return rows[0].n
    })
    expect(pendientes).toBe(1)
  })

  it('un enlace de recuperación tampoco basta: falta el código', async () => {
    const { id } = await crearCuenta()
    await activar(id)
    const token = await crearToken(id, 'recuperacion')

    expect(await restablecerContrasena(token, 'OtraContrasena1234!')).toEqual({ ok: true, segundoFactor: true })
    expect(await sesionesDe(id)).toBe(0)
  })

  it('con el código correcto se abre la sesión y el login a medias se gasta', async () => {
    const { id } = await crearCuenta()
    const { secreto } = await activar(id)
    const token = await crearToken(id, 'segundo_factor')
    const cookie = `${NOMBRE_COOKIE_VERIFICACION}=0.${token}`

    expect(await almacenCookiePeticion.run(cookie, () => verificarSegundoFactor(codigo(secreto)))).toEqual({ ok: true })
    expect(await sesionesDe(id)).toBe(1)
    // El mismo login a medias no sirve dos veces, ni con otro código bueno.
    expect(await almacenCookiePeticion.run(cookie, () => verificarSegundoFactor(codigo(secreto, 2)))).toMatchObject({ ok: false })
  })

  it('sin login a medias no hace nada', async () => {
    expect(await almacenCookiePeticion.run('', () => verificarSegundoFactor('123456'))).toEqual({
      ok: false,
      error: 'Han pasado demasiados minutos. Vuelve a iniciar sesión.',
    })
  })

  it('los códigos incorrectos cuentan para el límite del login: bloqueada, ni el correcto entra', async () => {
    const { id, email } = await crearCuenta()
    const { secreto } = await activar(id)

    for (let i = 0; i < FALLOS_LOGIN_POR_CUENTA; i++) {
      expect(await conLoginAMedias(id, () => verificarSegundoFactor('000000'))).toMatchObject({ ok: false })
    }
    expect(await conLoginAMedias(id, () => verificarSegundoFactor(codigo(secreto)))).toMatchObject({ ok: false })
    expect(await sesionesDe(id)).toBe(0)
    // Y la contraseña tampoco, con el mismo mensaje genérico del login.
    expect(await iniciarSesion(email, CONTRASENA)).toMatchObject({ ok: false })
  })
})

describe('Mi cuenta', () => {
  it('alta por las acciones, códigos nuevos y desactivar con un código', async () => {
    const { id } = await crearCuenta()

    const preparado = await comoSesion(id, prepararSegundoFactor)
    if (!preparado.ok) throw new Error(preparado.error)
    expect(preparado.qr.path).not.toBe('')
    const activado = await comoSesion(id, () => activarSegundoFactor(codigo(preparado.secreto, 0)))
    expect(activado).toMatchObject({ ok: true })

    const nuevos = await comoSesion(id, () => regenerarCodigosSegundoFactor(codigo(preparado.secreto, 1)))
    if (!nuevos.ok) throw new Error(nuevos.error)
    // Los anteriores dejan de valer.
    if (activado.ok) expect(await comprobar(id, activado.codigos[0])).toBe(false)

    expect(await comoSesion(id, () => desactivarSegundoFactorPropio('000000'))).toMatchObject({ ok: false })
    expect(await comoSesion(id, () => desactivarSegundoFactorPropio(nuevos.codigos[0]))).toEqual({ ok: true })
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ activo: false, codigosRestantes: 0 })
  })

  it('un rol de gestión no la puede desactivar', async () => {
    const { id } = await crearCuenta('admin')
    const { codigos } = await activar(id)

    expect(await comoSesion(id, () => desactivarSegundoFactorPropio(codigos[0]))).toEqual({
      ok: false,
      error: 'Tu rol gestiona datos del club: la verificación en dos pasos es obligatoria.',
    })
  })
})

describe('Quitar verificación en dos pasos (Admin › Personas)', () => {
  it('quien gestiona personas la quita, y queda auditado', async () => {
    const { id, personaId } = await crearCuenta('entrenador')
    await activar(id)

    expect(await accionComo('admin', () => quitarSegundoFactorPersona(personaId))).toEqual({ ok: true })
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ activo: false })
    const auditoria = await conTransaccionPropietario(async (c) => {
      const { rows } = await c.query(
        `select operacion, valores_anteriores, valores_nuevos from auditoria_datos_personales
          where tabla = 'credenciales_usuario' and registro_id = $1`,
        [id]
      )
      return rows
    })
    expect(auditoria).toEqual([{ operacion: 'UPDATE', valores_anteriores: { segundo_factor: true }, valores_nuevos: { segundo_factor: false } }])

    // Ya sin ella, lo dice.
    expect(await accionComo('admin', () => quitarSegundoFactorPersona(personaId))).toMatchObject({ ok: false })
  })

  it('una secretaría no la quita de una cuenta de dirección', async () => {
    const { id, personaId } = await crearCuenta('admin')
    await activar(id)

    expect(await accionComo('secretaria', () => quitarSegundoFactorPersona(personaId))).toMatchObject({ ok: false })
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ activo: true })
  })

  it('sin permiso de personas, no', async () => {
    const { id, personaId } = await crearCuenta('entrenador')
    await activar(id)

    expect(await accionComo('entrenadorAjeno', () => quitarSegundoFactorPersona(personaId))).toMatchObject({ ok: false })
    expect(await conTransaccionSistema((c) => estadoSegundoFactor(c, id))).toMatchObject({ activo: true })
  })
})
