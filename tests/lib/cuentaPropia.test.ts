import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { guardarDatosCuentaPropia, enviarEnlaceCambioContrasena, cerrarOtrasSesionesCuentaPropia } from '@/lib/actions/cuentaPropia'
import { obtenerCuentaPropia } from '@/lib/cuentaPropia'
import { obtenerDatosAjustesAdministrador } from '@/app/admin/ajustes/administrador/datos'
import {
  aprobarCambioEmail,
  confirmarCambioEmail,
  ERROR_DEMASIADOS_CAMBIOS_EMAIL,
  ERROR_ENLACE_APROBACION_CAMBIO_EMAIL,
  ERROR_ENLACE_CAMBIO_EMAIL,
  ERROR_SIN_CORREO_PARA_APROBAR_PROPIO,
} from '@/lib/auth/cambioEmail'
import { admitirSolicitudCambioEmail, CAMBIOS_EMAIL_POR_CUENTA, CAMBIOS_EMAIL_POR_DESTINO } from '@/lib/auth/limiteIntentos'
import { crearToken } from '@/lib/auth/tokens'
import { hashToken } from '@/lib/auth/tokenHash'
import { hashContrasena } from '@/lib/auth/contrasena'
import { buscarSesionPorToken, crearSesion } from '@/lib/auth/sesion'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { construirCookieSesion } from '../setup/peticionComo'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { marcaDeTiempoBD, registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { googleIdDe, sembrarGoogleIdDePrueba, sembrarHashDePrueba } from '../setup/credencialesDePrueba'

// Cuenta propia — Ajustes › Administrador (feature #675) y "Mi cuenta" de
// cualquier rol (feature #723) — contra la BD local real: datos de la cuenta
// propia, cambio verificado de email, enlace de cambio de
// contraseña y el equipo de administración con sus privilegios. Cada test
// crea sus propias cuentas (nunca toca las de USUARIOS_PRUEBA, que otros
// ficheros usan para iniciar sesión) y las registra para borrarlas.

vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
  ipYUserAgentActuales: async () => ({ ip: 'ip-prueba-675', userAgent: 'Navegador de prueba' }),
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as unknown as ReturnType<typeof nodemailer.createTransport>)

const limpieza = registroDeLimpieza()
let inicioFichero: string
beforeAll(async () => {
  inicioFichero = await marcaDeTiempoBD()
})
afterAll(async () => {
  await limpieza.limpiar()
  // Techdebt #1039: las solicitudes de cambio de email dejan filas en `intentos_acceso` (solo este fichero las escribe: `maxWorkers: 1`).
  await conTransaccionPropietario((client) =>
    client.query(`delete from intentos_acceso where tipo in ('cambio_email', 'cambio_email_destino') and creado_en >= $1`, [inicioFichero])
  )
})

beforeEach(() => {
  sendMail.mockClear()
})

type Rol = 'admin' | 'secretaria' | 'director_tecnico' | 'responsable_material' | 'entrenador' | 'deportista' | 'tutor'

async function crearCuenta(
  opciones: { rol?: Rol; contrasena?: boolean; google?: boolean; email?: string | null } = {}
): Promise<{ usuarioId: string; personaId: string; email: string | null }> {
  const email = opciones.email === undefined ? `admin-675-${randomUUID()}@test.local` : opciones.email
  const usuarioId = limpieza.usuario(
    await crearPerfilDePrueba(email ?? `sin-email-${randomUUID()}@test.local`, { rol: opciones.rol ?? 'admin' })
  )
  const personaId = await conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ persona_id: string }>(
      `update usuarios set email = $2 where id = $1 returning persona_id`,
      [usuarioId, email]
    )
    if (opciones.contrasena !== false) await sembrarHashDePrueba(client, usuarioId, await hashContrasena('Correcta1234!'))
    if (opciones.google) await sembrarGoogleIdDePrueba(client, usuarioId, `google-${randomUUID()}`)
    await client.query(`update personas set nombre_pila = 'Ana', primer_apellido = $2 where id = $1`, [
      rows[0].persona_id,
      `Prueba${randomUUID().slice(0, 8)}`,
    ])
    return rows[0].persona_id
  })
  return { usuarioId, personaId, email }
}

async function como<T>(usuarioId: string, accion: () => Promise<T>): Promise<T> {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

async function leerCuenta(usuarioId: string) {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{
      email: string | null
      username: string
      nombre_pila: string
      primer_apellido: string
      segundo_apellido: string | null
    }>(
      `select u.email, u.username, p.nombre_pila, p.primer_apellido, p.segundo_apellido
         from usuarios u join personas p on p.id = u.persona_id where u.id = $1`,
      [usuarioId]
    )
    return rows[0]
  })
}

function tokenDelEmailA(destino: string): string {
  const llamada = sendMail.mock.calls.find((c) => c[0].to === destino)
  const token = /\?token=([0-9a-f]+)/.exec(llamada?.[0]?.text ?? '')?.[1]
  if (!token) throw new Error(`No se envió ningún enlace a ${destino}`)
  return token
}

const NOMBRE = { nombre: 'Lucía', primerApellido: 'Martín', segundoApellido: 'Gómez' }

describe('guardarDatosCuentaPropia', () => {
  it('guarda nombre y apellidos y la base de datos recalcula el usuario', async () => {
    const cuenta = await crearCuenta()
    const antes = await leerCuenta(cuenta.usuarioId)

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: cuenta.email! }))

    expect(resultado).toEqual({ ok: true, emailPendiente: null })
    expect(refresh).toHaveBeenCalled()
    const despues = await leerCuenta(cuenta.usuarioId)
    expect(despues).toMatchObject({ nombre_pila: 'Lucía', primer_apellido: 'Martín', segundo_apellido: 'Gómez', email: cuenta.email })
    expect(despues.username).not.toBe(antes.username)
    expect(despues.username).toMatch(/^lucia\.margom/)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('rechaza un nombre sin primer apellido sin tocar nada', async () => {
    const cuenta = await crearCuenta()
    const antes = await leerCuenta(cuenta.usuarioId)

    const resultado = await como(cuenta.usuarioId, () =>
      guardarDatosCuentaPropia({ ...NOMBRE, primerApellido: '  ', email: cuenta.email! })
    )

    expect(resultado).toMatchObject({ ok: false })
    expect(await leerCuenta(cuenta.usuarioId)).toEqual(antes)
  })

  // Feature #1084: una sesión abierta no basta — primero lo aprueba el correo actual.
  it('un correo nuevo no se aplica ni se escribe a él: el enlace para aprobarlo va al correo actual', async () => {
    const cuenta = await crearCuenta()
    const nuevo = `nuevo-675-${randomUUID()}@test.local`

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: `  ${nuevo} ` }))

    expect(resultado).toEqual({ ok: true, emailPendiente: nuevo })
    expect(refresh).toHaveBeenCalled()
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: cuenta.email, subject: 'Aprueba el cambio de correo' })
    expect(sendMail.mock.calls[0][0].text).toContain('Se ha pedido cambiar el correo de tu cuenta de')
    expect(sendMail.mock.calls[0][0].text).toContain(nuevo)
    expect(sendMail.mock.calls[0][0].text).toContain('https://club.test/aprobar-cambio-email?token=')
    expect(sendMail.mock.calls[0][0].text).toContain('Si no has sido tú, no abras el enlace')

    const datos = await como(cuenta.usuarioId, () => obtenerDatosAjustesAdministrador(cuenta.usuarioId))
    expect(datos.propia.emailPendiente).toEqual({ email: nuevo, paso: 'aprobacion' })
  })

  it('una cuenta sin correo no puede pedir el cambio ella misma', async () => {
    const cuenta = await crearCuenta({ email: null, rol: 'deportista' })

    const resultado = await como(cuenta.usuarioId, () =>
      guardarDatosCuentaPropia({ ...NOMBRE, email: `nuevo-1084-${randomUUID()}@test.local` })
    )

    expect(resultado).toEqual({ ok: false, error: 'El nombre se ha guardado, pero el correo no.', errorEmail: ERROR_SIN_CORREO_PARA_APROBAR_PROPIO })
    expect(sendMail).not.toHaveBeenCalled()
    expect((await leerCuenta(cuenta.usuarioId)).email).toBeNull()
  })

  it.each([
    ['sin formato de correo', 'no-es-un-correo', 'Escribe un correo electrónico válido.'],
  ])('rechaza un correo %s', async (_caso, email, error) => {
    const cuenta = await crearCuenta()

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email }))

    expect(resultado).toEqual({ ok: false, error: 'El nombre se ha guardado, pero el correo no.', errorEmail: error })
    // El nombre sí se guardó: la pantalla se recarga aunque el correo falle.
    expect(refresh).toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Techdebt #1039: la respuesta no revela si un correo ya tiene cuenta.
  it('un correo que ya usa otra cuenta (sin distinguir mayúsculas) se contesta igual que uno libre, y al aprobarlo no se le escribe ni deja enlace', async () => {
    const cuenta = await crearCuenta()
    const otra = await crearCuenta()

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: otra.email!.toUpperCase() }))

    expect(resultado).toEqual({ ok: true, emailPendiente: otra.email!.toUpperCase() })
    expect(refresh).toHaveBeenCalled()
    const aprobacion = tokenDelEmailA(cuenta.email!)
    sendMail.mockClear()
    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: true })
    expect(sendMail).not.toHaveBeenCalled()
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
    const { rows } = await conTransaccionPropietario((client) =>
      client.query(`select 1 from tokens_credencial where usuario_id = $1 and tipo = 'cambio_email'`, [cuenta.usuarioId])
    )
    expect(rows).toHaveLength(0)
  })

  it('la misma cuenta solo puede pedir 3 cambios de correo por hora', async () => {
    const cuenta = await crearCuenta()
    const pedir = () => como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: `nuevo-1039-${randomUUID()}@test.local` }))

    for (let i = 0; i < CAMBIOS_EMAIL_POR_CUENTA; i++) expect(await pedir()).toMatchObject({ ok: true })
    sendMail.mockClear()
    const rechazada = await pedir()

    expect(rechazada).toEqual({
      ok: false,
      error: 'El nombre se ha guardado, pero el correo no.',
      errorEmail: ERROR_DEMASIADOS_CAMBIOS_EMAIL,
    })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un mismo buzón no recibe más de 3 solicitudes por hora, vengan de las cuentas que vengan', async () => {
    const destino = `buzon-1039-${randomUUID()}@test.local`
    const cuentas = await Promise.all(Array.from({ length: CAMBIOS_EMAIL_POR_DESTINO + 1 }, () => crearCuenta()))
    const pedir = (usuarioId: string, email = destino) => como(usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email }))

    for (const cuenta of cuentas.slice(0, CAMBIOS_EMAIL_POR_DESTINO)) expect(await pedir(cuenta.usuarioId)).toMatchObject({ ok: true })
    sendMail.mockClear()

    expect(await pedir(cuentas[CAMBIOS_EMAIL_POR_DESTINO].usuarioId, destino.toUpperCase())).toMatchObject({
      ok: false,
      errorEmail: ERROR_DEMASIADOS_CAMBIOS_EMAIL,
    })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un correo que ya usa otra cuenta también cuenta para el límite, para que no se distinga de uno libre', async () => {
    const cuenta = await crearCuenta()
    const otra = await crearCuenta()
    const pedir = (email: string) => como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email }))

    for (let i = 0; i < CAMBIOS_EMAIL_POR_CUENTA; i++) expect(await pedir(otra.email!)).toMatchObject({ ok: true })

    expect(await pedir(`libre-1039-${randomUUID()}@test.local`)).toMatchObject({ ok: false, errorEmail: ERROR_DEMASIADOS_CAMBIOS_EMAIL })
  })

  it('el mismo correo con otras mayúsculas no es un cambio', async () => {
    const cuenta = await crearCuenta()

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: cuenta.email!.toUpperCase() }))

    expect(resultado).toEqual({ ok: true, emailPendiente: null })
    expect(refresh).toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Feature #723: cualquier rol se edita a sí mismo (antes solo `gestionarClub`).
  it.each<Rol>(['secretaria', 'director_tecnico', 'responsable_material', 'entrenador', 'deportista', 'tutor'])(
    '%s guarda su propio nombre',
    async (rol) => {
      const cuenta = await crearCuenta({ rol })

      vi.mocked(refresh).mockClear()
      const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: cuenta.email! }))

      expect(resultado).toEqual({ ok: true, emailPendiente: null })
      expect(refresh).toHaveBeenCalled()
      expect(await leerCuenta(cuenta.usuarioId)).toMatchObject({ nombre_pila: 'Lucía', primer_apellido: 'Martín', segundo_apellido: 'Gómez' })
    }
  )

  it('solo cambia la persona de la sesión, nunca otra', async () => {
    const cuenta = await crearCuenta({ rol: 'entrenador' })
    const otra = await crearCuenta({ rol: 'entrenador' })
    const antesOtra = await leerCuenta(otra.usuarioId)

    await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: cuenta.email! }))

    expect(await leerCuenta(otra.usuarioId)).toEqual(antesOtra)
  })

  it('una cuenta que aún debe cambiar su contraseña inicial no puede usarla', async () => {
    const cuenta = await crearCuenta({ rol: 'deportista' })
    await conTransaccionPropietario((client) =>
      client.query('update usuarios set debe_cambiar_contrasena = true where id = $1', [cuenta.usuarioId])
    )
    const antes = await leerCuenta(cuenta.usuarioId)

    vi.mocked(refresh).mockClear()
    const resultado = await como(cuenta.usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: cuenta.email! }))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
    expect(await leerCuenta(cuenta.usuarioId)).toEqual(antes)
  })

  it('sin sesión no hace nada', async () => {
    expect(await guardarDatosCuentaPropia({ ...NOMBRE, email: 'x@test.local' })).toEqual({
      ok: false,
      error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
    })
  })
})

describe('admitirSolicitudCambioEmail (techdebt #1039)', () => {
  it('registra solo lo admitido y vuelve a admitir pasada la hora', async () => {
    const usuarioId = randomUUID()
    const destino = `ventana-1039-${randomUUID()}@test.local`
    const claves = [hashToken(`cambio_email:${usuarioId}`), hashToken(`cambio_email_destino:${destino}`)]
    const filas = () =>
      conTransaccionPropietario(async (client) => {
        const { rows } = await client.query<{ total: number }>(
          'select count(*)::int as total from intentos_acceso where identificador_hash = any($1::text[])',
          [claves]
        )
        return rows[0].total
      })

    for (let i = 0; i < CAMBIOS_EMAIL_POR_CUENTA; i++) expect(await admitirSolicitudCambioEmail(usuarioId, destino)).toBe(true)
    expect(await admitirSolicitudCambioEmail(usuarioId, destino)).toBe(false)
    // Cada solicitud admitida deja una fila por cuenta y otra por destino; la rechazada, ninguna.
    expect(await filas()).toBe(CAMBIOS_EMAIL_POR_CUENTA * 2)

    await conTransaccionPropietario((client) =>
      client.query(`update intentos_acceso set creado_en = now() - interval '61 minutes' where identificador_hash = any($1::text[])`, [claves])
    )
    expect(await admitirSolicitudCambioEmail(usuarioId, destino)).toBe(true)

    // Pasada la hora, sus filas ya no cuentan; las borra el siguiente alta o la purga de 24 horas, y aquí también.
    await conTransaccionPropietario((client) => client.query('delete from intentos_acceso where identificador_hash = any($1::text[])', [claves]))
  })
})

describe('actualizar_nombre_cuenta_propia (SQL)', () => {
  it('ni anon ni authenticated pueden ejecutarla', async () => {
    const permisos = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ rol: string; puede: boolean }>(
        `select r as rol, has_function_privilege(r, 'public.actualizar_nombre_cuenta_propia(text, text, text)', 'execute') as puede
           from unnest(array['anon', 'authenticated', 'app_voleibol']) as r`
      )
      return Object.fromEntries(rows.map((f) => [f.rol, f.puede]))
    })
    expect(permisos).toEqual({ anon: false, authenticated: false, app_voleibol: true })
  })
})

/** Pide el cambio desde Mi cuenta y lo aprueba desde el correo actual: devuelve el enlace de confirmación del nuevo. */
async function pedirYAprobar(usuarioId: string, emailActual: string): Promise<{ nuevo: string; token: string }> {
  const nuevo = `nuevo-675-${randomUUID()}@test.local`
  sendMail.mockClear()
  await como(usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: nuevo }))
  expect(await aprobarCambioEmail(tokenDelEmailA(emailActual))).toEqual({ ok: true })
  return { nuevo, token: tokenDelEmailA(nuevo) }
}

describe('aprobarCambioEmail (feature #1084)', () => {
  async function pedir(usuarioId: string, emailActual: string): Promise<{ nuevo: string; aprobacion: string }> {
    const nuevo = `nuevo-1084-${randomUUID()}@test.local`
    sendMail.mockClear()
    await como(usuarioId, () => guardarDatosCuentaPropia({ ...NOMBRE, email: nuevo }))
    return { nuevo, aprobacion: tokenDelEmailA(emailActual) }
  }

  it('envía el enlace de confirmación a la dirección nueva, sin cambiar todavía nada, y no vuelve a servir', async () => {
    const cuenta = await crearCuenta()
    const { nuevo, aprobacion } = await pedir(cuenta.usuarioId, cuenta.email!)
    sendMail.mockClear()

    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: true })

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: nuevo, subject: 'Confirma tu nuevo correo' })
    expect(sendMail.mock.calls[0][0].text).toContain('https://club.test/confirmar-email?token=')
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
    const datos = await como(cuenta.usuarioId, () => obtenerDatosAjustesAdministrador(cuenta.usuarioId))
    expect(datos.propia.emailPendiente).toEqual({ email: nuevo, paso: 'confirmacion' })
    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
  })

  it('el enlace de aprobación no sirve para confirmar, ni el de confirmación para aprobar', async () => {
    const cuenta = await crearCuenta()
    const { aprobacion } = await pedir(cuenta.usuarioId, cuenta.email!)

    expect(await confirmarCambioEmail(aprobacion)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)

    const { token } = await pedirYAprobar(cuenta.usuarioId, cuenta.email!)
    expect(await aprobarCambioEmail(token)).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
    expect(await aprobarCambioEmail('')).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
  })

  it('pedir otro cambio anula la aprobación y la confirmación pendientes', async () => {
    const cuenta = await crearCuenta()
    const primero = await pedirYAprobar(cuenta.usuarioId, cuenta.email!)
    const segundo = await pedir(cuenta.usuarioId, cuenta.email!)
    const tercero = await pedir(cuenta.usuarioId, cuenta.email!)

    expect(await confirmarCambioEmail(primero.token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect(await aprobarCambioEmail(segundo.aprobacion)).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
    expect(await aprobarCambioEmail(tercero.aprobacion)).toEqual({ ok: true })
  })

  it('caduca a las 24 horas', async () => {
    const cuenta = await crearCuenta()
    const { aprobacion } = await pedir(cuenta.usuarioId, cuenta.email!)
    await conTransaccionPropietario((c) =>
      c.query(
        `update tokens_credencial set expira_en = now() - interval '1 minute' where usuario_id = $1 and tipo = 'aprobacion_cambio_email'`,
        [cuenta.usuarioId]
      )
    )

    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
  })

  it('una cuenta desactivada no avanza', async () => {
    const cuenta = await crearCuenta()
    const { aprobacion } = await pedir(cuenta.usuarioId, cuenta.email!)
    await conTransaccionPropietario((c) => c.query('update usuarios set activo = false where id = $1', [cuenta.usuarioId]))
    sendMail.mockClear()

    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL })
    expect(sendMail).not.toHaveBeenCalled()
  })
})

describe('confirmarCambioEmail', () => {
  const pedirCambio = pedirYAprobar

  it('aplica el correo nuevo, avisa al anterior, mantiene la cuenta de Google y el enlace no vuelve a servir', async () => {
    const cuenta = await crearCuenta({ google: true })
    const { nuevo, token } = await pedirCambio(cuenta.usuarioId, cuenta.email!)
    const googleAntes = await googleIdDe(cuenta.usuarioId)
    sendMail.mockClear()

    expect(await confirmarCambioEmail(token)).toEqual({ ok: true })

    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(nuevo)
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: cuenta.email, subject: 'El correo de tu cuenta ha cambiado' })
    expect(sendMail.mock.calls[0][0].text).toContain(nuevo)
    expect(sendMail.mock.calls[0][0].text).not.toContain('token=')
    const googleDespues = await googleIdDe(cuenta.usuarioId)
    expect(googleDespues).toBe(googleAntes)
    expect(await confirmarCambioEmail(token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    const datos = await como(cuenta.usuarioId, () => obtenerDatosAjustesAdministrador(cuenta.usuarioId))
    expect(datos.propia.emailPendiente).toBeNull()
  })

  it('pedir otro cambio anula el enlace anterior', async () => {
    const cuenta = await crearCuenta()
    const primero = await pedirCambio(cuenta.usuarioId, cuenta.email!)
    const segundo = await pedirCambio(cuenta.usuarioId, cuenta.email!)

    expect(await confirmarCambioEmail(primero.token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect(await confirmarCambioEmail(segundo.token)).toEqual({ ok: true })
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(segundo.nuevo)
  })

  it('un enlace caducado no sirve', async () => {
    const cuenta = await crearCuenta()
    const { token } = await pedirCambio(cuenta.usuarioId, cuenta.email!)
    await conTransaccionPropietario((c) =>
      c.query(`update tokens_credencial set expira_en = now() - interval '1 minute' where usuario_id = $1 and tipo = 'cambio_email'`, [cuenta.usuarioId])
    )

    expect(await confirmarCambioEmail(token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
  })

  it('un token de recuperación no sirve para cambiar el correo', async () => {
    const cuenta = await crearCuenta()
    const token = await crearToken(cuenta.usuarioId, 'recuperacion')

    expect(await confirmarCambioEmail(token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect(await confirmarCambioEmail('')).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
  })

  it('una cuenta desactivada no cambia de correo', async () => {
    const cuenta = await crearCuenta()
    const { token } = await pedirCambio(cuenta.usuarioId, cuenta.email!)
    await conTransaccionPropietario((c) => c.query('update usuarios set activo = false where id = $1', [cuenta.usuarioId]))

    expect(await confirmarCambioEmail(token)).toEqual({ ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL })
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
  })

  it('si otra cuenta ha cogido el correo entretanto, no se aplica', async () => {
    const cuenta = await crearCuenta()
    const { nuevo, token } = await pedirCambio(cuenta.usuarioId, cuenta.email!)
    await crearCuenta({ email: nuevo })

    expect(await confirmarCambioEmail(token)).toEqual({
      ok: false,
      error: 'Ese correo ya lo usa otra cuenta. Vuelve a pedir el cambio con otro distinto.',
    })
    expect((await leerCuenta(cuenta.usuarioId)).email).toBe(cuenta.email)
  })

  it.each(['cambio_email', 'aprobacion_cambio_email'])('la base de datos exige el email nuevo solo en los tokens de cambio de email (%s)', async (tipo) => {
    const cuenta = await crearCuenta()
    await expect(
      conTransaccionPropietario((c) =>
        c.query(`insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en) values ($1, $2, $3, now())`, [
          cuenta.usuarioId,
          tipo,
          randomUUID(),
        ])
      )
    ).rejects.toThrow(/tokens_credencial_email_nuevo_chk/)
    await expect(
      conTransaccionPropietario((c) =>
        c.query(
          `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en, email_nuevo) values ($1, 'recuperacion', $2, now(), 'x@test.local')`,
          [cuenta.usuarioId, randomUUID()]
        )
      )
    ).rejects.toThrow(/tokens_credencial_email_nuevo_chk/)
  })
})

describe('enviarEnlaceCambioContrasena', () => {
  it('con contraseña, envía el enlace de recuperación a su correo', async () => {
    const cuenta = await crearCuenta()

    expect(await como(cuenta.usuarioId, () => enviarEnlaceCambioContrasena())).toEqual({ ok: true })

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(cuenta.email)
    expect(sendMail.mock.calls[0][0].text).toContain('https://club.test/restablecer-contrasena?token=')
  })

  it('con solo Google no hay contraseña que cambiar', async () => {
    const cuenta = await crearCuenta({ contrasena: false, google: true })

    expect(await como(cuenta.usuarioId, () => enviarEnlaceCambioContrasena())).toEqual({
      ok: false,
      error: 'Tu cuenta no usa contraseña: accedes con Google.',
    })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un deportista con contraseña también la usa (feature #723)', async () => {
    const cuenta = await crearCuenta({ rol: 'deportista' })

    expect(await como(cuenta.usuarioId, () => enviarEnlaceCambioContrasena())).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: cuenta.email }))
  })
})

// Feature #1057: «Cerrar las demás sesiones» de Mi cuenta.
describe('cerrarOtrasSesionesCuentaPropia', () => {
  const sesionesDe = (usuarioId: string) =>
    conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ token_hash: string }>('select token_hash from sesiones_autenticacion where usuario_id = $1', [usuarioId])
      return rows.map((fila) => fila.token_hash).sort()
    })

  /** Una sesión «de este dispositivo» (la cookie de la petición) y otras dos abiertas en otros. */
  async function abrirSesiones(usuarioId: string) {
    const actual = await crearSesion(usuarioId)
    const otras = [await crearSesion(usuarioId), await crearSesion(usuarioId)]
    return { actual, otras }
  }
  const cerrarComo = (token: string) => almacenCookiePeticion.run(construirCookieSesion(token), () => cerrarOtrasSesionesCuentaPropia())

  it('cierra las demás sesiones de la cuenta, conserva la actual y dice cuántas eran', async () => {
    const cuenta = await crearCuenta()
    const { actual } = await abrirSesiones(cuenta.usuarioId)

    expect(await cerrarComo(actual)).toEqual({ ok: true, cerradas: 2 })

    expect(await sesionesDe(cuenta.usuarioId)).toEqual([hashToken(actual)])
  })

  it('no toca las sesiones de otra cuenta ni los enlaces pendientes de la propia', async () => {
    const cuenta = await crearCuenta()
    const otra = await crearCuenta()
    const { actual } = await abrirSesiones(cuenta.usuarioId)
    await abrirSesiones(otra.usuarioId)
    const sesionesOtra = await sesionesDe(otra.usuarioId)
    await crearToken(cuenta.usuarioId, 'recuperacion')

    await cerrarComo(actual)

    expect(await sesionesDe(otra.usuarioId)).toEqual(sesionesOtra)
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ usado_en: Date | null }>('select usado_en from tokens_credencial where usuario_id = $1', [cuenta.usuarioId])
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].usado_en).toBeNull()
  })

  it('sin otras sesiones abiertas no cierra nada', async () => {
    const cuenta = await crearCuenta()
    const actual = await crearSesion(cuenta.usuarioId)

    expect(await cerrarComo(actual)).toEqual({ ok: true, cerradas: 0 })
    expect(await sesionesDe(cuenta.usuarioId)).toEqual([hashToken(actual)])
  })

  it('una sesión ya caducada se borra pero no cuenta como cerrada', async () => {
    const cuenta = await crearCuenta()
    const { actual, otras } = await abrirSesiones(cuenta.usuarioId)
    await conTransaccionPropietario((client) =>
      client.query(`update sesiones_autenticacion set expira_en = now() - interval '1 day' where token_hash = $1`, [hashToken(otras[0])])
    )

    expect(await cerrarComo(actual)).toEqual({ ok: true, cerradas: 1 })
    expect(await sesionesDe(cuenta.usuarioId)).toEqual([hashToken(actual)])
  })

  it('la sesión que se conserva sigue sirviendo y las cerradas ya no', async () => {
    const cuenta = await crearCuenta()
    const { actual, otras } = await abrirSesiones(cuenta.usuarioId)

    await cerrarComo(actual)

    expect(await buscarSesionPorToken(hashToken(actual))).toBe(cuenta.usuarioId)
    expect(await buscarSesionPorToken(hashToken(otras[0]))).toBeNull()
    expect(await buscarSesionPorToken(hashToken(otras[1]))).toBeNull()
  })

  it.each<Rol>(['admin', 'entrenador', 'deportista', 'tutor'])('%s cierra las suyas', async (rol) => {
    const cuenta = await crearCuenta({ rol })
    const { actual } = await abrirSesiones(cuenta.usuarioId)

    expect(await cerrarComo(actual)).toEqual({ ok: true, cerradas: 2 })
  })

  it('una cuenta que aún debe cambiar su contraseña inicial no cierra nada', async () => {
    const cuenta = await crearCuenta({ rol: 'deportista' })
    const { actual } = await abrirSesiones(cuenta.usuarioId)
    const antes = await sesionesDe(cuenta.usuarioId)
    await conTransaccionPropietario((client) =>
      client.query('update usuarios set debe_cambiar_contrasena = true where id = $1', [cuenta.usuarioId])
    )

    expect(await cerrarComo(actual)).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(await sesionesDe(cuenta.usuarioId)).toEqual(antes)
  })

  it('sin sesión no hace nada', async () => {
    const cuenta = await crearCuenta()
    await abrirSesiones(cuenta.usuarioId)
    const antes = await sesionesDe(cuenta.usuarioId)

    expect(await cerrarOtrasSesionesCuentaPropia()).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(await sesionesDe(cuenta.usuarioId)).toEqual(antes)
  })
})

describe('obtenerDatosAjustesAdministrador', () => {
  it('métodos de acceso reales, sin contraseñas ni tokens', async () => {
    const cuenta = await crearCuenta({ google: true })

    const { propia } = await como(cuenta.usuarioId, () => obtenerDatosAjustesAdministrador(cuenta.usuarioId))

    expect(propia).toMatchObject({
      personaId: cuenta.personaId,
      email: cuenta.email,
      tieneCuenta: true,
      tieneContrasena: true,
      tieneGoogle: true,
      tieneEmailRecuperacion: true,
      roles: ['Administrador'],
      emailPendiente: null,
    })
    expect(JSON.stringify(propia)).not.toMatch(/password|hash|google_id|google-|token/i)
    expect(propia.privilegios.puede).toContain('Ajustes del club, pabellones y alertas')
    expect(propia.privilegios.noPuede).toEqual(['Vista de entrenador', 'Contacto de los tutores de sus equipos'])
  })

  it('el equipo incluye al resto de administración, sin uno mismo ni a quien solo entrena', async () => {
    const cuenta = await crearCuenta()
    const secretaria = await crearCuenta({ rol: 'secretaria' })
    const entrenador = await crearCuenta({ rol: 'entrenador' })
    const tesoreroId = limpieza.persona(
      await conTransaccionPropietario(async (c) => {
        const { rows } = await c.query<{ id: string }>(
          `insert into personas (nombre_pila, primer_apellido, club_id) values ('Tesorero', 'Prueba675', club_unico_id()) returning id`
        )
        await c.query(`insert into persona_roles (persona_id, rol, club_id) values ($1, 'tesorero', club_unico_id())`, [rows[0].id])
        return rows[0].id
      })
    )

    const { equipo } = await como(cuenta.usuarioId, () => obtenerDatosAjustesAdministrador(cuenta.usuarioId))
    const ids = equipo.map((p) => p.personaId)

    expect(ids).not.toContain(cuenta.personaId)
    expect(ids).not.toContain(entrenador.personaId)
    const filaSecretaria = equipo.find((p) => p.personaId === secretaria.personaId)!
    expect(filaSecretaria.roles).toEqual(['Secretaría'])
    expect(filaSecretaria.privilegios.puede).toEqual(['Entrar en Administración', 'Personas: altas, datos de contacto y DNI'])
    expect(filaSecretaria.privilegios.noPuede).toContain('Ajustes del club, pabellones y alertas')
    const filaTesorero = equipo.find((p) => p.personaId === tesoreroId)!
    expect(filaTesorero).toMatchObject({ tieneCuenta: false, email: null, roles: ['Tesorería'], privilegios: { puede: [] } })
  })
})

describe('obtenerCuentaPropia (feature #723)', () => {
  it('la cuenta de un deportista: sus datos, métodos reales y ningún privilegio de gestión', async () => {
    const cuenta = await crearCuenta({ rol: 'deportista' })

    const propia = await como(cuenta.usuarioId, () => obtenerCuentaPropia(cuenta.usuarioId))

    expect(propia).toMatchObject({
      nombrePila: 'Ana',
      roles: ['Deportista'],
      email: cuenta.email,
      tieneContrasena: true,
      tieneGoogle: false,
      tieneEmailRecuperacion: true,
      emailPendiente: null,
    })
    expect(propia.privilegios.puede).toEqual([])
    expect(JSON.stringify(propia)).not.toMatch(/hash|token|\$2[aby]\$/i)
  })
})
