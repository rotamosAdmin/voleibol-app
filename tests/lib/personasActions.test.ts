import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'
import nodemailer from 'nodemailer'
import { actualizarDatosPersona, alternarActivoPersona, obtenerDniPersona } from '@/app/admin/personas/actions'
import { enviarEnlaceRestablecerContrasenaPersona, generarContrasenaTemporalPersona } from '@/app/admin/personas/cuentaPersonaActions'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { aprobarCambioEmail, confirmarCambioEmail, ERROR_SIN_CORREO_PARA_APROBAR_OTRA } from '@/lib/auth/cambioEmail'
import { claveLogin } from '@/lib/auth/limiteIntentos'
import { buscarSesionPorToken, crearSesion } from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { MARCADOR_SOLICITUD_RESTABLECIMIENTO } from '@/lib/operaciones/solicitudRestablecimiento'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba, idDeUsuarioDePrueba, personaIdDe, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { marcaDeTiempoBD, registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'

// afterEach (no afterAll): varios tests de este fichero reutilizan el mismo
// nombre literal ("Nombre sin cambios") — con limpieza diferida al final del
// fichero coexistirían varias personas de prueba con ese nombre a la vez,
// disparando la validación real de "ya existe otra persona con ese nombre"
// (actualizarDatosPersona). Limpiar tras cada `it`, como antes, evita la
// colisión y sigue protegiendo contra un `expect()` que falle a mitad de test.
const limpieza = registroDeLimpieza()
afterEach(() => limpieza.limpiar())

// Feature #1084: pedir un cambio de email de login deja filas del límite de
// solicitudes (techdebt #1039) en `intentos_acceso`, a nombre de quien lo pide.
let inicioFichero: string
beforeAll(async () => {
  inicioFichero = await marcaDeTiempoBD()
})
afterAll(() =>
  conTransaccionPropietario((client) =>
    client.query(`delete from intentos_acceso where tipo in ('cambio_email', 'cambio_email_destino') and creado_en >= $1`, [inicioFichero])
  )
)

function tokenDelEmailA(destino: string): string {
  const llamada = sendMail.mock.calls.find((c) => c[0].to === destino)
  const token = /\?token=([0-9a-f]+)/.exec(llamada?.[0]?.text ?? '')?.[1]
  if (!token) throw new Error(`No se envió ningún enlace a ${destino}`)
  return token
}

// enviarEnlaceRestablecerContrasenaPersona() reutiliza desde la sub-issue 120.3
// (issue #179) el mismo helper que solicitarRecuperacion() (lib/auth/recuperacion.ts,
// envío de email vía nodemailer) — mismo mock que tests/lib/authActions.test.ts.
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

beforeEach(() => {
  sendMail.mockClear()
})

// Feature #144: el nombre llega en tres partes; los apellidos van aquí para
// no repetirlos en cada llamada que no los prueba.
const SIN_DATOS_AMPLIADOS = { primerApellido: 'Prueba', segundoApellido: '', dni: '', emailContacto: '', direccion: '' }

// Regresión de la techdebt #151 (heredada por la issue #276, que consolida
// las 3 pantallas de entrenadores/deportistas/familias en Personas):
// `actualizarDatosPersona`/`alternarActivoPersona` solo están protegidas por
// la policy RLS "Solo el admin gestiona usuarios". Al leer/escribir vía
// lib/db/ (conexión como "postgres", que Postgres exime de RLS por ser el
// dueño de la tabla — ver docs/DATABASE.md), esa protección desaparece y
// hace falta el chequeo de rol explícito en el propio código — este test
// cubre justo eso.

function emailDePrueba() {
  return `persona-prueba-${randomUUID()}@test.local`
}

async function crearPersonaDePrueba(rol: 'entrenador' | 'admin' | 'secretaria' = 'entrenador') {
  const email = emailDePrueba()
  const id = limpieza.usuario(await crearPerfilDePrueba(email, { rol }))
  return { id, email, personaId: await personaIdDe(id) }
}

// Feature #582: el DNI vive en `datos_federativos_persona`, no en `personas`.
async function dniGuardado(personaId: string) {
  const { data } = await admin.from('datos_federativos_persona').select('dni').eq('persona_id', personaId)
  return data?.length ? data[0].dni : undefined
}

describe('actualizarDatosPersona', () => {
  it('un admin puede cambiar el nombre y el teléfono de otra persona', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: nuevoNombre, email, telefono: '600123123', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('personas(nombre, telefono)').eq('id', id).single()
    expect(relacionUna<{ nombre: string | null }>(perfil?.personas)?.nombre).toBe(`${nuevoNombre} Prueba`)
    expect(relacionUna<{ telefono: string | null }>(perfil?.personas)?.telefono).toBe('600123123')
  })

  // Feature #144: el usuario no se edita — lo recalcula la base de datos al
  // cambiar el nombre o los apellidos, y se conserva si no cambian.
  it('cambiar el nombre o los apellidos recalcula el usuario nominal; si no cambian, se conserva', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()
    const nombre = `Nombre ${randomUUID()}`
    const usuarioDe = async () => (await admin.from('usuarios').select('username').eq('id', id).single()).data!.username

    await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { ...SIN_DATOS_AMPLIADOS, nombre, primerApellido: 'Pérez', segundoApellido: 'Gómez', email, telefono: '' })
    )
    const tras = await usuarioDe()
    expect(tras).toMatch(/^nombre[a-z]*\.pergom\d*$/)

    await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { ...SIN_DATOS_AMPLIADOS, nombre, primerApellido: 'Pérez', segundoApellido: 'Gómez', email, telefono: '600' })
    )
    expect(await usuarioDe()).toBe(tras)

    await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { ...SIN_DATOS_AMPLIADOS, nombre, primerApellido: 'Ruiz', segundoApellido: 'de la Fuente', email, telefono: '600' })
    )
    expect(await usuarioDe()).toMatch(/^nombre[a-z]*\.ruifue\d*$/)
  })

  it('sin primer apellido no guarda', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()
    const { data: antes } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { ...SIN_DATOS_AMPLIADOS, nombre: 'Ana', primerApellido: ' ', email, telefono: '' })
    )

    expect(resultado).toEqual({ ok: false, error: 'El primer apellido es obligatorio' })
    const { data: despues } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect(relacionUna<{ nombre: string | null }>(despues?.personas)?.nombre).toBe(relacionUna<{ nombre: string | null }>(antes?.personas)?.nombre)
  })

  it('un admin puede cambiar el dni, el email de contacto y la dirección de otra persona', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, {
        nombre: 'Nombre sin cambios',
        primerApellido: 'Prueba',
        segundoApellido: '',
        email,
        telefono: '',
        dni: '12345678A',
        emailContacto: 'contacto@email.com',
        direccion: 'C/ Las Rozas, 12, Collado Villalba (Madrid)',
      })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin
      .from('usuarios')
      .select('personas(email, direccion)')
      .eq('id', id)
      .single()
    expect(await dniGuardado(personaId)).toBe('12345678A')
    expect(relacionUna<{ email: string | null }>(perfil?.personas)?.email).toBe('contacto@email.com')
    expect(relacionUna<{ direccion: string | null }>(perfil?.personas)?.direccion).toBe('C/ Las Rozas, 12, Collado Villalba (Madrid)')
  })

  // Feature #1084: desde una sesión de administración abierta bastaba para
  // quedarse con cualquier cuenta. Ahora lo aprueba el correo de quien lo
  // pide y lo confirma la dirección nueva.
  it('un email de login nuevo no se aplica al guardar: lo aprueba el correo del admin y lo confirma la dirección nueva', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()
    const nuevoEmail = emailDePrueba()
    const emailAdmin = USUARIOS_PRUEBA.admin.email
    const emailDe = async () => (await admin.from('usuarios').select('email').eq('id', id).single()).data?.email

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre sin cambios', email: nuevoEmail, telefono: '600111222', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true, emailPendiente: nuevoEmail })
    expect(await emailDe()).toBe(email)
    const { data: perfil } = await admin.from('usuarios').select('personas(telefono)').eq('id', id).single()
    expect(relacionUna<{ telefono: string | null }>(perfil?.personas)?.telefono).toBe('600111222')
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: emailAdmin, subject: 'Aprueba el cambio de correo' })
    expect(sendMail.mock.calls[0][0].text).toContain('https://club.test/aprobar-cambio-email?token=')
    expect(sendMail.mock.calls[0][0].text).toContain(`Has pedido cambiar el correo de acceso de Nombre sin cambios Prueba`)

    const aprobacion = tokenDelEmailA(emailAdmin)
    sendMail.mockClear()
    expect(await aprobarCambioEmail(aprobacion)).toEqual({ ok: true })
    expect(await emailDe()).toBe(email)
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: nuevoEmail, subject: 'Confirma tu nuevo correo' })

    const confirmacion = tokenDelEmailA(nuevoEmail)
    sendMail.mockClear()
    expect(await confirmarCambioEmail(confirmacion)).toEqual({ ok: true })
    expect(await emailDe()).toBe(nuevoEmail)
    expect(sendMail.mock.calls.map((c) => [c[0].to, c[0].subject])).toEqual([[email, 'El correo de tu cuenta ha cambiado']])
  })

  it('sin correo en la cuenta de quien lo pide no se puede pedir el cambio', async () => {
    const gestora = await crearPersonaDePrueba('admin')
    await conTransaccionPropietario((client) => client.query('update usuarios set email = null where id = $1', [gestora.id]))
    const { id, email, personaId } = await crearPersonaDePrueba()
    const token = await crearSesion(gestora.id)

    const resultado = await almacenCookiePeticion.run(construirCookieSesion(token), () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre sin cambios', email: emailDePrueba(), telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({
      ok: false,
      error: `Los demás datos se han guardado, pero el email de login no: ${ERROR_SIN_CORREO_PARA_APROBAR_OTRA}`,
    })
    expect(sendMail).not.toHaveBeenCalled()
    const { data: perfil } = await admin.from('usuarios').select('email').eq('id', id).single()
    expect(perfil?.email).toBe(email)
  })

  // Feature #144: toda cuenta tiene usuario, así que el email de login puede
  // quedar vacío (antes, issue #502, solo si había usuario).
  it('permite dejar vacío el email de login: la cuenta conserva su usuario', async () => {
    const { id, personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre sin cambios', email: '  ', telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('email, username').eq('id', id).single()
    expect(perfil?.email).toBeNull()
    expect(perfil?.username).toMatch(/^nombresincambios\.pru\d*$/)
  })

  it('no permite cambiar el email de login a uno ya usado por otro usuario', async () => {
    const otra = await crearPersonaDePrueba()
    const { id, email, personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre sin cambios', email: otra.email, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/ya existe/i)
    const { data: perfil } = await admin.from('usuarios').select('email').eq('id', id).single()
    expect(perfil?.email).toBe(email)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otra persona', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()
    const { data: antes } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre no autorizado', email, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)
    const { data: despues } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect(relacionUna<{ nombre: string | null }>(despues?.personas)?.nombre).toBe(relacionUna<{ nombre: string | null }>(antes?.personas)?.nombre)
  })

  // Feature #579: un deportista menor de 14 no tiene cuenta, así que la
  // edición se identifica por persona y no toca `usuarios`.
  async function crearPersonaSinCuentaDePrueba(): Promise<string> {
    const { data, error } = await admin.from('personas').insert({ primer_apellido: '', nombre_pila: `Sin cuenta ${randomUUID()}` }).select('id').single()
    if (error || !data) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    return limpieza.persona(data.id as string)
  }

  it('edita a una persona sin cuenta y guarda la fecha de nacimiento con solo el año (feature #579)', async () => {
    const personaId = await crearPersonaSinCuentaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: `Nombre ${randomUUID()}`, telefono: '611222333', fechaNacimiento: '2015', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data } = await admin.from('personas').select('telefono, fecha_nacimiento, fecha_nacimiento_solo_anio').eq('id', personaId).single()
    expect(data).toEqual({ telefono: '611222333', fecha_nacimiento: '2015-12-31', fecha_nacimiento_solo_anio: true })
  })

  it('sin fecha guarda "ha cumplido 14 años"; al poner una fecha se descarta (feature #622)', async () => {
    const personaId = await crearPersonaSinCuentaDePrueba()
    const nombre = `Nombre ${randomUUID()}`

    expect(
      await accionComo('admin', () =>
        actualizarDatosPersona(personaId, { nombre, telefono: '', fechaNacimiento: '', mayorDe14SinFecha: true, ...SIN_DATOS_AMPLIADOS })
      )
    ).toEqual({ ok: true })
    const { data: sinFecha } = await admin.from('personas').select('fecha_nacimiento, mayor_de_14_sin_fecha').eq('id', personaId).single()
    expect(sinFecha).toEqual({ fecha_nacimiento: null, mayor_de_14_sin_fecha: true })

    expect(
      await accionComo('admin', () =>
        actualizarDatosPersona(personaId, { nombre, telefono: '', fechaNacimiento: '2010', mayorDe14SinFecha: true, ...SIN_DATOS_AMPLIADOS })
      )
    ).toEqual({ ok: true })
    const { data: conFecha } = await admin.from('personas').select('fecha_nacimiento, mayor_de_14_sin_fecha').eq('id', personaId).single()
    expect(conFecha).toEqual({ fecha_nacimiento: '2010-12-31', mayor_de_14_sin_fecha: false })
  })

  it('rechaza una fecha de nacimiento mal escrita sin guardar nada (feature #579)', async () => {
    const personaId = await crearPersonaSinCuentaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre cambiado', telefono: '', fechaNacimiento: '2015-07-01', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    const { data } = await admin.from('personas').select('nombre, fecha_nacimiento').eq('id', personaId).single()
    expect(data?.nombre).not.toBe('Nombre cambiado')
    expect(data?.fecha_nacimiento).toBeNull()
  })
})

describe('alternarActivoPersona', () => {
  it('un admin puede desactivar a otra persona', async () => {
    const { id } = await crearPersonaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => alternarActivoPersona(id, false))

    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)
  })

  it('un entrenador (no admin) NO puede desactivar a otra persona', async () => {
    const { id } = await crearPersonaDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoPersona(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)
  })
})

describe('enviarEnlaceRestablecerContrasenaPersona', () => {
  it('envía un email con un enlace de recuperación a la persona', async () => {
    const { email, personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo('secretaria', () => enviarEnlaceRestablecerContrasenaPersona(personaId))

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
  })

  // Feature #646: recibe la persona, no un email — el destino lo decide el
  // servidor; sin ninguno, no envía nada y remite a la contraseña temporal.
  it('una cuenta sin ningún email: no envía nada y lo indica', async () => {
    const { id, personaId } = await crearPersonaDePrueba()
    await conTransaccionPropietario((client) =>
      client.query('update usuarios set email = null, username = $1 where id = $2', [`usuario-${randomUUID()}`, id])
    )

    const resultado = await accionComo('admin', () => enviarEnlaceRestablecerContrasenaPersona(personaId))

    expect(resultado).toEqual({
      ok: false,
      error: 'Esta cuenta no tiene ningún email al que enviar el enlace. Genera una contraseña temporal.',
    })
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Bugfix #652: antes no comprobaba ni la sesión — cualquiera hacía que el
  // club enviara emails de recuperación a cualquier dirección.
  it('sin sesión no envía nada', async () => {
    const { personaId } = await crearPersonaDePrueba()

    const resultado = await almacenCookiePeticion.run('', () => enviarEnlaceRestablecerContrasenaPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it.each(['entrenadorPrincipal', 'directorTecnico'] as const)('sin gestionarPersonas (%s) no envía nada', async (usuario) => {
    const { personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo(usuario, () => enviarEnlaceRestablecerContrasenaPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Issue #161: una secretaria no restablece el acceso de un admin.
  it('una secretaria no puede enviarlo a la cuenta de un admin', async () => {
    const { personaId } = await crearPersonaDePrueba('admin')

    const resultado = await accionComo('secretaria', () => enviarEnlaceRestablecerContrasenaPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(sendMail).not.toHaveBeenCalled()
  })
})

// Feature #646: contraseña temporal para una cuenta sin email.
describe('generarContrasenaTemporalPersona', () => {
  async function cuentaDe(id: string) {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ password_hash: string; debe_cambiar_contrasena: boolean }>(
        `select c.password_hash, u.debe_cambiar_contrasena
           from usuarios u join credenciales_usuario c on c.usuario_id = u.id
          where u.id = $1`,
        [id]
      )
      return rows[0]
    })
  }

  it('fija una contraseña aleatoria, obliga a cambiarla, resuelve la solicitud abierta y quita los bloqueos de login', async () => {
    const { id, personaId } = await crearPersonaDePrueba()
    const operacionId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into operaciones (tipo, area_responsable, persona_id, descripcion)
         values ('solicitud', 'Administración', $1, $2) returning id`,
        [personaId, `${MARCADOR_SOLICITUD_RESTABLECIMIENTO} de prueba`]
      )
      await client.query(
        `insert into intentos_acceso (tipo, identificador_hash, bloqueado_hasta) values ('bloqueo_login', $1, now() + interval '1 hour')`,
        [claveLogin(id, '')]
      )
      return rows[0].id
    })

    const resultado = await accionComo('secretaria', () => generarContrasenaTemporalPersona(personaId))

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.contrasena).toMatch(/^[A-Za-z2-9]{12}$/)
    const cuenta = await cuentaDe(id)
    expect(await verificarContrasena(resultado.contrasena, cuenta.password_hash)).toBe(true)
    expect(cuenta.debe_cambiar_contrasena).toBe(true)

    const { data: operacion } = await admin.from('operaciones').select('estado, resuelta_por').eq('id', operacionId).single()
    expect(operacion?.estado).toBe('resuelta')
    expect(operacion?.resuelta_por).toBe(await idDeUsuarioDePrueba('secretaria'))

    const bloqueos = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query('select 1 from intentos_acceso where identificador_hash = $1', [claveLogin(id, '')])
      return rows.length
    })
    expect(bloqueos).toBe(0)
  })

  // Techdebt #890: con la contraseña anterior pudo abrirse sesión en otro sitio.
  it('cierra las sesiones abiertas de la cuenta', async () => {
    const { id, personaId } = await crearPersonaDePrueba()
    const tokenAnterior = await crearSesion(id)

    const resultado = await accionComo('admin', () => generarContrasenaTemporalPersona(personaId))

    expect(resultado.ok).toBe(true)
    expect(await buscarSesionPorToken(hashToken(tokenAnterior))).toBeNull()
  })

  it('dos generaciones dan contraseñas distintas', async () => {
    const { personaId } = await crearPersonaDePrueba()

    const primera = await accionComo('admin', () => generarContrasenaTemporalPersona(personaId))
    const segunda = await accionComo('admin', () => generarContrasenaTemporalPersona(personaId))

    expect(primera.ok && segunda.ok && primera.contrasena !== segunda.contrasena).toBe(true)
  })

  it('una cuenta desactivada: no la toca', async () => {
    const { id, personaId } = await crearPersonaDePrueba()
    await conTransaccionPropietario((client) => client.query('update usuarios set activo = false where id = $1', [id]))
    const antes = await cuentaDe(id)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => generarContrasenaTemporalPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'Esta persona no tiene una cuenta activa.' })
    expect(refresh).not.toHaveBeenCalled()
    expect(await cuentaDe(id)).toEqual(antes)
  })

  it.each(['entrenadorPrincipal', 'directorTecnico'] as const)('sin gestionarPersonas (%s) no la toca', async (usuario) => {
    const { id, personaId } = await crearPersonaDePrueba()
    const antes = await cuentaDe(id)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo(usuario, () => generarContrasenaTemporalPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()
    expect(await cuentaDe(id)).toEqual(antes)
  })

  it('sin sesión no la toca', async () => {
    const { personaId } = await crearPersonaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await almacenCookiePeticion.run('', () => generarContrasenaTemporalPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('una secretaria no puede generarla para un admin', async () => {
    const { id, personaId } = await crearPersonaDePrueba('admin')
    const antes = await cuentaDe(id)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('secretaria', () => generarContrasenaTemporalPersona(personaId))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()
    expect(await cuentaDe(id)).toEqual(antes)
  })
})

// Feature #581: la secretaria gestiona Personas, salvo a un admin o a otra
// secretaria (podría cambiarle el email de login y quedarse con la cuenta).
describe('secretaria', () => {
  it('puede editar los datos de un entrenador', async () => {
    const { id, email, personaId } = await crearPersonaDePrueba()

    const resultado = await accionComo('secretaria', () =>
      actualizarDatosPersona(personaId, { nombre: `Editado ${randomUUID()}`, email, telefono: '600999999', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('personas(telefono)').eq('id', id).single()
    expect(relacionUna<{ telefono: string | null }>(perfil?.personas)?.telefono).toBe('600999999')
  })

  it.each(['admin', 'secretaria'] as const)('NO puede editar ni desactivar a un %s', async (rol) => {
    const { id, email, personaId } = await crearPersonaDePrueba(rol)

    const editado = await accionComo('secretaria', () =>
      actualizarDatosPersona(personaId, { nombre: 'Intruso', email: `robado-${randomUUID()}@test.local`, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )
    const desactivado = await accionComo('secretaria', () => alternarActivoPersona(id, false))

    expect(editado.ok).toBe(false)
    expect(desactivado.ok).toBe(false)
    const { data: perfil } = await admin.from('usuarios').select('email, activo').eq('id', id).single()
    expect(perfil).toEqual({ email, activo: true })
  })
})

describe('datos federativos (feature #582)', () => {
  function editarDni(personaId: string, email: string, dni: string) {
    return accionComo('admin', () =>
      actualizarDatosPersona(personaId, { nombre: 'Nombre sin cambios', email, telefono: '', ...SIN_DATOS_AMPLIADOS, dni })
    )
  }

  it('la primera edición crea la fila y las siguientes la actualizan', async () => {
    const { email, personaId } = await crearPersonaDePrueba()
    expect(await dniGuardado(personaId)).toBeUndefined()

    expect(await editarDni(personaId, email, '12345678A')).toEqual({ ok: true })
    expect(await dniGuardado(personaId)).toBe('12345678A')

    expect(await editarDni(personaId, email, '87654321B')).toEqual({ ok: true })
    expect(await dniGuardado(personaId)).toBe('87654321B')

    expect(await editarDni(personaId, email, '  ')).toEqual({ ok: true })
    expect(await dniGuardado(personaId)).toBeNull()
  })

  it('se borran con la persona (ON DELETE CASCADE)', async () => {
    // Persona sin cuenta (feature #579): se puede borrar sin tocar `usuarios`.
    const personaId = randomUUID()
    await admin.from('personas').insert({ id: personaId, primer_apellido: '', nombre_pila: `Persona de prueba ${personaId}` })
    limpieza.persona(personaId)
    await admin.from('datos_federativos_persona').insert({ persona_id: personaId, dni: '12345678A' })
    expect(await dniGuardado(personaId)).toBe('12345678A')

    const { error } = await admin.from('personas').delete().eq('id', personaId)

    expect(error).toBeNull()
    expect(await dniGuardado(personaId)).toBeUndefined()
  })
})

describe('obtenerDniPersona', () => {
  async function conDni() {
    const persona = await crearPersonaDePrueba()
    await admin.from('datos_federativos_persona').insert({ persona_id: persona.personaId, dni: '12345678A' })
    return persona
  }

  async function lecturasDni(personaId: string): Promise<(string | null)[]> {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ usuario_id: string | null }>(
        "select usuario_id from auditoria_datos_personales where persona_id = $1 and operacion = 'VER_DNI'",
        [personaId]
      )
    )
    return rows.map((r) => r.usuario_id)
  }

  it.each(['admin', 'secretaria'] as const)('%s recibe el DNI completo para editarlo', async (usuario) => {
    const { personaId } = await conDni()

    expect(await accionComo(usuario, () => obtenerDniPersona(personaId))).toEqual({ ok: true, dni: '12345678A' })
    // Feature #584: cada lectura del DNI completo queda auditada.
    expect(await lecturasDni(personaId)).toEqual([await idDeUsuarioDePrueba(usuario)])
  })

  it('sin DNI guardado no registra ninguna lectura', async () => {
    const { personaId } = await crearPersonaDePrueba()

    expect(await accionComo('admin', () => obtenerDniPersona(personaId))).toEqual({ ok: true, dni: null })
    expect(await lecturasDni(personaId)).toEqual([])
  })

  it('un entrenador NO lo recibe', async () => {
    const { personaId } = await conDni()

    const resultado = await accionComo('entrenadorPrincipal', () => obtenerDniPersona(personaId))
    expect(resultado.ok).toBe(false)
    expect(await lecturasDni(personaId)).toEqual([])
  })
})
