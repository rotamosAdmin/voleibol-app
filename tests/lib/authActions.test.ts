import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import {
  iniciarSesion,
  solicitarRecuperacion,
  restablecerContrasena,
  aceptarInvitacion,
  cambiarContrasenaInicial,
  registrarAcusePrivacidad,
} from '@/lib/actions/auth'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { crearToken, crearTokenCambioEmail } from '@/lib/auth/tokens'
import { ERROR_CONTRASENA_FILTRADA } from '@/lib/auth/contrasenaFiltrada'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { hashContrasena } from '@/lib/auth/contrasena'
import { hashToken } from '@/lib/auth/tokenHash'
import { buscarSesionPorToken, crearSesion, NOMBRE_COOKIE_SESION } from '@/lib/auth/sesion'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail } from '@/lib/email/coloresEmail'
import { obtenerTextoLegalVigente } from '@/lib/textosLegales'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { hashDeContrasenaDe, sembrarHashDePrueba } from '../setup/credencialesDePrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Cubre la sub-issue 120.3 (issue #179): solicitarRecuperacion()/
// restablecerContrasena() dejan de depender de Supabase Auth
// (resetPasswordForEmail/updateUser) y pasan a lib/auth/tokens.ts +
// lib/auth/recuperacion.ts (envío de email vía nodemailer, mismo mecanismo
// que lib/notificarIncidencia.ts).
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
// Techdebt #654: una IP distinta en cada test, para que los fallos de login
// y las solicitudes de recuperación de un test no cuenten en el límite de
// intentos de otro (ni de una ejecución anterior). afterEach borra todas las
// filas de `intentos_acceso` de esa IP — también los bloqueos, que guardan
// la IP del fallo que los provoca.
const peticion = vi.hoisted(() => ({ ip: '' }))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
  ipYUserAgentActuales: async () => ({ ip: peticion.ip, userAgent: 'Navegador de prueba' }),
}))

// El factory de vi.mock() no puede cerrar sobre variables externas (se eleva
// por encima de los imports), así que el spy se conecta aquí, una vez
// importado el módulo ya mockeado (mismo patrón que tests/lib/notificarIncidencia.test.ts).
const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

const ERROR_CREDENCIALES = 'Email/usuario o contraseña incorrectos.'
const ERROR_ENLACE_CADUCADO =
  'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".'
const ERROR_INVITACION_CADUCADA =
  'No se ha podido activar la cuenta. El enlace puede haber caducado — pide al administrador que te invite de nuevo.'
const PASSWORD_CORRECTA = 'Correcta1234!'

// Un solo hash de PASSWORD_CORRECTA para todo el fichero: con los parámetros
// de scrypt de #1042 cada uno cuesta medio segundo. Compartir la sal entre
// cuentas de prueba no cambia nada de lo que se comprueba.
let hashPasswordCorrectaEnCache: Promise<string> | null = null
function hashPasswordCorrecta(): Promise<string> {
  hashPasswordCorrectaEnCache ??= hashContrasena(PASSWORD_CORRECTA)
  return hashPasswordCorrectaEnCache
}

beforeEach(() => {
  sendMail.mockClear()
  peticion.ip = `ip-prueba-${randomUUID()}`
})

afterEach(async () => {
  await conTransaccionPropietario((client) =>
    client.query('delete from intentos_acceso where ip_hash = $1', [hashToken(`ip:${peticion.ip}`)])
  )
})

async function crearPerfilDePrueba(
  passwordHash: string | null,
  activo = true
): Promise<{ id: string; email: string }> {
  const email = `iniciar-sesion-${randomUUID()}@test.local`
  const id = await conTransaccionPropietario(async (client) => {
    const { rows: personaRows } = await client.query<{ id: string }>(
      `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
      [email]
    )
    const { rows } = await client.query<{ id: string }>(
      'insert into usuarios (persona_id, email, activo) values ($1, $2, $3) returning id',
      [personaRows[0].id, email, activo]
    )
    if (passwordHash !== null) await sembrarHashDePrueba(client, rows[0].id, passwordHash)
    return rows[0].id
  })
  return { id: limpieza.usuario(id), email }
}

/** Extrae el token de recuperación del enlace incluido en el último email enviado. */
function tokenDelUltimoEmail(): string {
  const enlace = sendMail.mock.calls.at(-1)?.[0]?.text as string
  const token = /\?token=([0-9a-f]+)/.exec(enlace)?.[1]
  if (!token) throw new Error(`No se encontró ningún token en el último email enviado: ${enlace}`)
  return token
}

// Contraseña temporal de una cuenta solo-usuario (feature #647: aleatoria, ya
// no la fija "PASSWORD"); aquí, una fija para poder entrar con ella.
const CONTRASENA_TEMPORAL = 'Tmp4zKq8wRta'

async function crearPerfilConUsername(username: string, debeCambiarContrasena = true): Promise<{ id: string }> {
  const id = await conTransaccionPropietario(async (client) => {
    const { rows: personaRows } = await client.query<{ id: string }>(
      `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
      [username]
    )
    const { rows } = await client.query<{ id: string }>(
      `insert into usuarios (persona_id, username, debe_cambiar_contrasena)
       values ($1, $2, $3) returning id`,
      [personaRows[0].id, username, debeCambiarContrasena]
    )
    await sembrarHashDePrueba(client, rows[0].id, await hashContrasena(CONTRASENA_TEMPORAL))
    return rows[0].id
  })
  return { id: limpieza.usuario(id) }
}

async function contarSesiones(perfilId: string): Promise<number> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ total: string }>(
      'select count(*)::text as total from sesiones_autenticacion where usuario_id = $1',
      [perfilId]
    )
    return Number(rows[0].total)
  })
}

/** Enlaces (tokens) sin usar de la cuenta, de cualquier tipo. */
async function contarTokensPendientes(perfilId: string): Promise<number> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ total: string }>(
      'select count(*)::text as total from tokens_credencial where usuario_id = $1 and usado_en is null',
      [perfilId]
    )
    return Number(rows[0].total)
  })
}

/** Simula que Have I Been Pwned conoce `contrasena` (techdebt #1042). */
function hibpConoce(contrasena: string) {
  const sha1 = createHash('sha1').update(contrasena).digest('hex').toUpperCase()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(`${sha1.slice(5)}:12\r\n`)))
}

async function ultimoLoginDe(perfilId: string): Promise<Date | null> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ ultimo_login_en: string | null }>(
      'select ultimo_login_en from usuarios where id = $1',
      [perfilId]
    )
    return rows[0].ultimo_login_en ? new Date(rows[0].ultimo_login_en) : null
  })
}

describe('iniciarSesion', () => {
  it('con contraseña incorrecta devuelve credenciales inválidas y no crea sesión', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, 'Incorrecta1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)
    expect(await ultimoLoginDe(id)).toBeNull()
  })

  it('con password_hash NULL (perfil todavía no restablecido) devuelve credenciales inválidas', async () => {
    const { id, email } = await crearPerfilDePrueba(null)

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, 'CualquierCosa1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)
    expect(await ultimoLoginDe(id)).toBeNull()
  })

  it('con credenciales correctas crea una sesión', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  // Techdebt #1042: un hash del formato antiguo (parámetros por defecto de
  // Node) se sustituye en el primer login por uno con los actuales.
  it('un hash del formato antiguo se rehashea al entrar, y la contraseña sigue valiendo', async () => {
    const salt = randomBytes(16).toString('hex')
    const { id, email } = await crearPerfilDePrueba(`${salt}:${scryptSync(PASSWORD_CORRECTA, salt, 64).toString('hex')}`)

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    const nuevo = (await hashDeContrasenaDe(id))!
    expect(nuevo).toMatch(/^scrypt\$131072\$8\$1\$/)
    expect(await verificarContrasena(PASSWORD_CORRECTA, nuevo)).toBe(true)
  })

  it('con credenciales correctas actualiza ultimo_login_en (issue #275)', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    expect(await ultimoLoginDe(id)).toBeNull()

    const antes = new Date()
    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    const ultimoLogin = await ultimoLoginDe(id)
    expect(ultimoLogin).not.toBeNull()
    expect(ultimoLogin!.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000)
  })

  it('un email que no existe devuelve credenciales inválidas', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      iniciarSesion(`no-existe-${randomUUID()}@test.local`, 'CualquierCosa1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
  })

  // Issue #502: un único campo acepta email o nombre de usuario.
  it('con nombre de usuario y contraseña correcta crea una sesión', async () => {
    const username = `usuario-${randomUUID()}`
    const { id } = await crearPerfilConUsername(username, false)
    await conTransaccionPropietario(async (client) => {
      await sembrarHashDePrueba(client, id, await hashPasswordCorrecta())
    })

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(username, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  it('un nombre de usuario que no existe devuelve credenciales inválidas', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      iniciarSesion(`no-existe-${randomUUID()}`, 'CualquierCosa1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
  })

  it('una cuenta solo-usuario puede entrar con su contraseña temporal', async () => {
    const username = `usuario-${randomUUID()}`
    const { id } = await crearPerfilConUsername(username)

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(username, CONTRASENA_TEMPORAL))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  // Bugfix #651: el identificador se compara sin mayúsculas pero literal —
  // `_`/`%` no son comodines (antes `ilike`).
  it('el email con otras mayúsculas sigue entrando', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email.toUpperCase(), PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  it('un email con `_` o `%` como comodín no entra en la cuenta que coincidiría con el patrón', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    for (const patron of [email.replace('-', '_'), `${email.slice(0, 20)}%`]) {
      const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(patron, PASSWORD_CORRECTA))
      expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    }
    expect(await contarSesiones(id)).toBe(0)
  })

  it('un nombre de usuario con `_` como comodín no entra en la cuenta que coincidiría con el patrón', async () => {
    const username = `usuario-${randomUUID()}`
    const { id } = await crearPerfilConUsername(username)

    const resultado = await almacenCookiePeticion.run('', () =>
      iniciarSesion(username.replace('-', '_'), CONTRASENA_TEMPORAL)
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)
  })
})

// Techdebt #654: límite de intentos (lib/auth/limiteIntentos.ts). Cada test
// tiene su propia IP (beforeEach), así que los recuentos por IP empiezan en
// cero; el paso del tiempo se simula moviendo hacia atrás las filas de esa IP.
// Hasta 21 logins por test, cada uno con su scrypt (medio segundo con los
// parámetros de #1042): más que el límite general de 20 s.
describe('límite de intentos de login', { timeout: 60_000 }, () => {
  // Alertas de operaciones generadas por estos tests: `persona_id` es ON
  // DELETE SET NULL, así que no caen solas al borrar el usuario de prueba.
  const personasConAlerta: string[] = []
  afterEach(async () => {
    await conTransaccionPropietario((client) =>
      client.query("delete from operaciones where tipo = 'alerta' and persona_id = any($1::uuid[])", [personasConAlerta])
    )
  })

  async function fallar(identificador: string, veces: number) {
    for (let i = 0; i < veces; i++) {
      const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(identificador, 'Incorrecta1234!'))
      expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    }
  }

  async function entrar(identificador: string, contrasena = PASSWORD_CORRECTA) {
    return almacenCookiePeticion.run('', () => iniciarSesion(identificador, contrasena))
  }

  /** Simula el paso de `minutos` moviendo hacia atrás las filas de la IP del test. */
  async function pasanMinutos(minutos: number) {
    await conTransaccionPropietario((client) =>
      client.query(
        `update intentos_acceso
            set creado_en = creado_en - make_interval(mins => $2),
                bloqueado_hasta = bloqueado_hasta - make_interval(mins => $2)
          where ip_hash = $1`,
        [hashToken(`ip:${peticion.ip}`), minutos]
      )
    )
  }

  async function bloqueosDeLaIp(): Promise<number[]> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ minutos: number }>(
        `select round(extract(epoch from bloqueado_hasta - creado_en) / 60)::int as minutos
           from intentos_acceso where tipo = 'bloqueo_login' and ip_hash = $1 order by creado_en`,
        [hashToken(`ip:${peticion.ip}`)]
      )
      return rows.map((r) => r.minutos)
    })
  }

  async function alertasDe(usuarioId: string): Promise<string[]> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ descripcion: string }>(
        `select o.descripcion from operaciones o join usuarios u on u.persona_id = o.persona_id
          where u.id = $1 and o.tipo = 'alerta'`,
        [usuarioId]
      )
      return rows.map((r) => r.descripcion)
    })
  }

  async function personaDe(usuarioId: string): Promise<string> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [
        usuarioId,
      ])
      return rows[0].persona_id
    })
  }

  it('4 fallos no bloquean, y un login correcto pone el contador a cero', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await fallar(email, 4)
    expect(await entrar(email)).toEqual({ ok: true })
    await fallar(email, 4)
    expect(await entrar(email)).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(2)
  })

  it('5 fallos bloquean la cuenta 15 minutos: ni la contraseña correcta entra', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await fallar(email, 5)
    expect(await entrar(email)).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)
    expect(await bloqueosDeLaIp()).toEqual([15])

    await pasanMinutos(14)
    expect(await entrar(email)).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    await pasanMinutos(2)
    expect(await entrar(email)).toEqual({ ok: true })
  })

  it('los intentos durante el bloqueo no lo alargan', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await fallar(email, 5)
    await pasanMinutos(10)
    await fallar(email, 10)
    await pasanMinutos(6)

    expect(await entrar(email)).toEqual({ ok: true })
    expect(await bloqueosDeLaIp()).toEqual([15])
  })

  it('el email y el nombre de usuario de una cuenta comparten contador', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    const username = `usuario-${randomUUID()}`
    await conTransaccionPropietario((client) =>
      client.query('update usuarios set username = $1 where id = $2', [username, id])
    )

    await fallar(email, 3)
    await fallar(username.toUpperCase(), 2)

    expect(await entrar(email)).toEqual({ ok: false, error: ERROR_CREDENCIALES })
  })

  it('una cuenta que no existe se bloquea igual (el bloqueo no delata qué cuentas existen)', async () => {
    await fallar(`no-existe-${randomUUID()}@test.local`, 5)

    expect(await bloqueosDeLaIp()).toEqual([15])
  })

  it('bloqueo progresivo: 15 minutos, 1 hora y 24 horas, y el tercero genera una alerta', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    personasConAlerta.push(await personaDe(id))

    await fallar(email, 5)
    await pasanMinutos(16)
    await fallar(email, 5)
    expect(await alertasDe(id)).toEqual([])

    await pasanMinutos(61)
    await fallar(email, 5)
    expect(await bloqueosDeLaIp()).toEqual([15, 60, 24 * 60])

    const alertas = await alertasDe(id)
    expect(alertas).toHaveLength(1)
    expect(alertas[0]).toMatch(/^Intentos de acceso repetidos: la cuenta de .+ se ha bloqueado 3 veces en 24 horas/)

    await pasanMinutos(23 * 60)
    expect(await entrar(email)).toEqual({ ok: false, error: ERROR_CREDENCIALES })
  })

  it('con la alerta desactivada, el tercer bloqueo no genera ninguna', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    personasConAlerta.push(await personaDe(id))
    await conTransaccionPropietario((client) =>
      client.query(
        "update configuracion_alertas set activa = false where club_id = club_unico_id() and codigo = 'intentos_acceso_repetidos'"
      )
    )
    try {
      await fallar(email, 5)
      await pasanMinutos(16)
      await fallar(email, 5)
      await pasanMinutos(61)
      await fallar(email, 5)

      expect(await bloqueosDeLaIp()).toEqual([15, 60, 24 * 60])
      expect(await alertasDe(id)).toEqual([])
    } finally {
      await conTransaccionPropietario((client) =>
        client.query(
          "update configuracion_alertas set activa = true where club_id = club_unico_id() and codigo = 'intentos_acceso_repetidos'"
        )
      )
    }
  })

  it('20 fallos desde una IP la bloquean para cualquier cuenta; desde otra IP se sigue entrando', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    for (let i = 0; i < 5; i++) await fallar(`no-existe-${randomUUID()}@test.local`, 4)
    expect(await entrar(email)).toEqual({ ok: false, error: ERROR_CREDENCIALES })

    const ipBloqueada = peticion.ip
    peticion.ip = `ip-prueba-${randomUUID()}`
    try {
      expect(await entrar(email)).toEqual({ ok: true })
    } finally {
      peticion.ip = ipBloqueada
    }
  })

  it('restablecer la contraseña con el enlace quita el bloqueo de la cuenta', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await fallar(email, 5)

    await solicitarRecuperacion(email)
    const resultado = await almacenCookiePeticion.run('', () =>
      restablecerContrasena(tokenDelUltimoEmail(), 'NuevaClave1234!')
    )
    expect(resultado).toEqual({ ok: true })

    expect(await entrar(email, 'NuevaClave1234!')).toEqual({ ok: true })
    expect(await bloqueosDeLaIp()).toEqual([])
    expect(await contarSesiones(id)).toBe(2)
  })
})

describe('límite de solicitudes de recuperación', () => {
  it('más de 3 solicitudes del mismo email en una hora no envían nada', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    for (let i = 0; i < 4; i++) await solicitarRecuperacion(i % 2 ? email.toUpperCase() : email)

    expect(sendMail).toHaveBeenCalledTimes(3)
  })

  it('más de 10 solicitudes desde una IP en una hora no envían nada; desde otra IP sí', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    for (let i = 0; i < 10; i++) await solicitarRecuperacion(`no-existe-${randomUUID()}@test.local`)
    await solicitarRecuperacion(email)
    expect(sendMail).not.toHaveBeenCalled()

    const ipLimitada = peticion.ip
    peticion.ip = `ip-prueba-${randomUUID()}`
    try {
      await solicitarRecuperacion(email)
      expect(sendMail).toHaveBeenCalledTimes(1)
    } finally {
      // afterEach solo borra las filas de la IP del test: estas, aquí.
      await conTransaccionPropietario((client) =>
        client.query('delete from intentos_acceso where ip_hash = $1', [hashToken(`ip:${peticion.ip}`)])
      )
      peticion.ip = ipLimitada
    }
  })
})

// Issue #502: pantalla obligatoria tras el primer login de una cuenta
// solo-usuario (debe_cambiar_contrasena = true) — ver proxy.ts para el
// bloqueo de navegación que la precede.
describe('cambiarContrasenaInicial', () => {
  async function sesionComo(perfilId: string) {
    const token = await crearSesion(perfilId)
    return `${NOMBRE_COOKIE_SESION}=${token}`
  }

  async function debeCambiarContrasenaDe(perfilId: string): Promise<boolean> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ debe_cambiar_contrasena: boolean }>(
        'select debe_cambiar_contrasena from usuarios where id = $1',
        [perfilId]
      )
      return rows[0].debe_cambiar_contrasena
    })
  }

  it('sin sesión: devuelve no autenticado', async () => {
    const resultado = await almacenCookiePeticion.run('', () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })

  it('contraseña demasiado corta: no actualiza nada', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('abc'))

    expect(resultado).toEqual({ ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' })
    expect(await debeCambiarContrasenaDe(id)).toBe(true)
  })

  // Features #646/#647: tras una contraseña temporal generada por el club, no
  // vale quedarse con ella.
  it('igual a la contraseña actual: la rechaza', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    await conTransaccionPropietario(async (client) =>
      sembrarHashDePrueba(client, id, await hashContrasena('Temporal1234'))
    )
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('Temporal1234'))

    expect(resultado).toEqual({ ok: false, error: 'La nueva contraseña debe ser distinta de la que te han dado.' })
    expect(await debeCambiarContrasenaDe(id)).toBe(true)
  })

  it('contraseña válida y distinta: la fija y quita la marca de cambio obligatorio', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await debeCambiarContrasenaDe(id)).toBe(false)

    const passwordHash = (await hashDeContrasenaDe(id))!
    expect(await verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })

  // Techdebt #890: las sesiones abiertas con la temporal se cierran; la de
  // quien la cambia sigue valiendo.
  it('cierra las demás sesiones de la cuenta, pero no la actual', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const tokenOtroDispositivo = await crearSesion(id)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await buscarSesionPorToken(hashToken(tokenOtroDispositivo))).toBeNull()
    expect(await buscarSesionPorToken(hashToken(cookie.split('=')[1]))).toBe(id)
    expect(await contarSesiones(id)).toBe(1)
  })

  // Techdebt #1042: sin la marca, cambiar la contraseña pide el enlace del
  // email; una sesión abierta (quizá robada) no basta.
  it('sin la marca de contraseña temporal no cambia nada', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`, false)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(await verificarContrasena(CONTRASENA_TEMPORAL, (await hashDeContrasenaDe(id))!)).toBe(true)
  })

  it('anula los enlaces pendientes de la cuenta', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    await crearToken(id, 'recuperacion')
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarTokensPendientes(id)).toBe(0)
  })

  it('una contraseña filtrada se rechaza', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)
    hibpConoce('NuevaClave1234!')

    try {
      const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))
      expect(resultado).toEqual({ ok: false, error: ERROR_CONTRASENA_FILTRADA })
      expect(await debeCambiarContrasenaDe(id)).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('solicitarRecuperacion', () => {
  it('perfil activo: envía un email con un enlace de recuperación', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await solicitarRecuperacion(email)

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].from.name).toBe((await obtenerClubActual()).nombre)
    expect(tokenDelUltimoEmail()).toMatch(/^[0-9a-f]{64}$/)
    // Feature #715: colores de la paleta del club, no fijos.
    expect(sendMail.mock.calls[0][0].html).toContain(`color:${(await obtenerColoresEmail()).primario};`)
  })

  it('perfil inactivo: no envía ningún email (issue #8)', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta(), false)

    await solicitarRecuperacion(email)

    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un email que no existe: no envía ningún email', async () => {
    await solicitarRecuperacion(`no-existe-${randomUUID()}@test.local`)

    expect(sendMail).not.toHaveBeenCalled()
  })

  // Bugfix #651: con `ilike`, `iniciar_sesion-…` encontraba la cuenta
  // `iniciar-sesion-…` y le enviaba el token de esa cuenta a la dirección
  // escrita — toma de cuenta.
  it('un email con `_` o `%` como comodín no envía el enlace de otra cuenta', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await solicitarRecuperacion(email.replace('-', '_'))
    await solicitarRecuperacion(`${email.slice(0, 20)}%`)

    expect(sendMail).not.toHaveBeenCalled()
  })

  it('el email con otras mayúsculas sigue recibiendo el enlace', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())

    await solicitarRecuperacion(email.toUpperCase())

    expect(sendMail).toHaveBeenCalledTimes(1)
  })
})

// Feature #646: por usuario, y a quién va el enlace de una cuenta sin email
// de login (contacto → tutores) o, sin ningún email, la solicitud en
// Operaciones.
describe('solicitarRecuperacion sin email de login', () => {
  async function crearCuentaSoloUsuario(emailContacto: string | null = null) {
    const username = `solo-usuario-${randomUUID()}`
    const { usuarioId, personaId } = await conTransaccionPropietario(async (client) => {
      const { rows: personaRows } = await client.query<{ id: string }>(
        `insert into personas (nombre_pila, primer_apellido, email, club_id) values ($1, '', $2, club_unico_id()) returning id`,
        [`Deportista ${username}`, emailContacto]
      )
      const { rows } = await client.query<{ id: string }>(
        'insert into usuarios (persona_id, username) values ($1, $2) returning id',
        [personaRows[0].id, username]
      )
      await sembrarHashDePrueba(client, rows[0].id, await hashPasswordCorrecta())
      return { usuarioId: rows[0].id, personaId: personaRows[0].id }
    })
    limpieza.usuario(usuarioId)
    return { usuarioId, personaId, username }
  }

  /** Familia con `personaDeportistaId` de hijo y un tutor por cada entrada (email de login y/o de contacto). */
  async function crearFamilia(
    personaDeportistaId: string,
    tutores: { emailLogin?: string; emailContacto?: string; activo?: boolean }[]
  ) {
    const familiaId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>('insert into familias default values returning id')
      return rows[0].id
    })
    limpieza.familia(familiaId)
    await conTransaccionPropietario((client) =>
      client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [
        familiaId,
        personaDeportistaId,
      ])
    )
    for (const tutor of tutores) {
      const personaId = await conTransaccionPropietario(async (client) => {
        const { rows } = await client.query<{ id: string }>(
          `insert into personas (nombre_pila, primer_apellido, email, club_id) values ($1, '', $2, club_unico_id()) returning id`,
          [`Tutor ${randomUUID()}`, tutor.emailContacto ?? null]
        )
        return rows[0].id
      })
      if (tutor.emailLogin) {
        const usuarioId = await conTransaccionPropietario(async (client) => {
          const { rows } = await client.query<{ id: string }>(
            'insert into usuarios (persona_id, email, activo) values ($1, $2, $3) returning id',
            [personaId, tutor.emailLogin, tutor.activo ?? true]
          )
          return rows[0].id
        })
        limpieza.usuario(usuarioId)
      } else {
        limpieza.persona(personaId)
      }
      await conTransaccionPropietario((client) =>
        client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [familiaId, personaId])
      )
    }
  }

  async function solicitudesAbiertasDe(personaId: string): Promise<{ descripcion: string; area_responsable: string }[]> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query(
        `select descripcion, area_responsable from operaciones
          where persona_id = $1 and tipo = 'solicitud' and estado = 'abierta' and creador_id is null`,
        [personaId]
      )
      return rows
    })
  }

  it('por nombre de usuario (otras mayúsculas), con email de contacto: el enlace va al de contacto', async () => {
    const contacto = `contacto-${randomUUID()}@test.local`
    const { username } = await crearCuentaSoloUsuario(contacto)

    await solicitarRecuperacion(username.toUpperCase())

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(contacto)
    expect(sendMail.mock.calls[0][0].text).toContain(`usuario ${username}`)
  })

  it('sin email propio: un correo a cada tutor con email (de login o de contacto), con el mismo enlace', async () => {
    const { personaId, username } = await crearCuentaSoloUsuario()
    const tutorLogin = `tutor-login-${randomUUID()}@test.local`
    const tutorContacto = `tutor-contacto-${randomUUID()}@test.local`
    const tutorDesactivado = `tutor-desactivado-${randomUUID()}@test.local`
    await crearFamilia(personaId, [
      { emailLogin: tutorLogin, emailContacto: `ignorado-${randomUUID()}@test.local` },
      { emailContacto: tutorContacto },
      { emailLogin: tutorDesactivado, activo: false },
      {},
    ])

    await solicitarRecuperacion(username)

    const destinatarios = sendMail.mock.calls.map((llamada) => llamada[0].to).sort()
    expect(destinatarios).toEqual([tutorContacto, tutorLogin].sort())
    expect(sendMail.mock.calls[0][0].text).toContain(`de la cuenta de Deportista ${username}`)
    const token = tokenDelUltimoEmail()
    expect(sendMail.mock.calls[0][0].text).toContain(token)
    expect(await solicitudesAbiertasDe(personaId)).toEqual([])
  })

  it('sin ningún email: crea una solicitud en Operaciones (Administración) y no la duplica', async () => {
    const { personaId, username } = await crearCuentaSoloUsuario()

    await solicitarRecuperacion(username)
    await solicitarRecuperacion(username)

    expect(sendMail).not.toHaveBeenCalled()
    const solicitudes = await solicitudesAbiertasDe(personaId)
    expect(solicitudes).toHaveLength(1)
    expect(solicitudes[0].area_responsable).toBe('Administración')
    expect(solicitudes[0].descripcion).toContain('Solicitud de restablecimiento de contraseña')
    expect(solicitudes[0].descripcion).toContain(`usuario ${username}`)
  })

  it('cuenta desactivada sin ningún email: ni envía nada ni crea solicitud', async () => {
    const { usuarioId, personaId, username } = await crearCuentaSoloUsuario()
    await conTransaccionPropietario((client) => client.query('update usuarios set activo = false where id = $1', [usuarioId]))

    await solicitarRecuperacion(username)

    expect(sendMail).not.toHaveBeenCalled()
    expect(await solicitudesAbiertasDe(personaId)).toEqual([])
  })
})

describe('restablecerContrasena', () => {
  it('token válido: actualiza el hash, crea sesión y consume el token', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)

    const passwordHash = (await hashDeContrasenaDe(id))!
    expect(await verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })

  // Techdebt #890: la política se comprueba en el servidor, aunque se llame a
  // la acción sin pasar por el formulario, y sin gastar el enlace.
  it('contraseña de menos de 8 caracteres o de más de 128: la rechaza sin consumir el token', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    for (const contrasena of ['', '1234567', 'a'.repeat(129)]) {
      const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, contrasena))
      expect(resultado.ok).toBe(false)
    }
    expect(await contarSesiones(id)).toBe(0)

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))
    expect(resultado).toEqual({ ok: true })
  })

  // Techdebt #1042: fijar la contraseña deja usados todos los enlaces de la
  // cuenta, y pedir otra recuperación anula la anterior.
  it('anula los demás enlaces pendientes de la cuenta (invitación y cambio de email)', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await crearToken(id, 'invitacion')
    await crearTokenCambioEmail(id, `nuevo-${randomUUID()}@test.local`)
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarTokensPendientes(id)).toBe(0)
  })

  it('pedir otra recuperación anula el enlace anterior', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const tokenAnterior = tokenDelUltimoEmail()
    await solicitarRecuperacion(email)
    const tokenNuevo = tokenDelUltimoEmail()

    expect(await almacenCookiePeticion.run('', () => restablecerContrasena(tokenAnterior, 'NuevaClave1234!'))).toEqual({
      ok: false,
      error: ERROR_ENLACE_CADUCADO,
    })
    expect(await almacenCookiePeticion.run('', () => restablecerContrasena(tokenNuevo, 'NuevaClave1234!'))).toEqual({ ok: true })
  })

  it('una contraseña filtrada se rechaza sin consumir el token', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()
    hibpConoce('Filtrada1234!')

    try {
      const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'Filtrada1234!'))
      expect(resultado).toEqual({ ok: false, error: ERROR_CONTRASENA_FILTRADA })
    } finally {
      vi.unstubAllGlobals()
    }
    expect(await contarSesiones(id)).toBe(0)
    expect(await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))).toEqual({ ok: true })
  })

  it('con un enlace caducado no consulta las contraseñas filtradas', async () => {
    const fetchFalso = vi.fn(async () => new Response(''))
    vi.stubGlobal('fetch', fetchFalso)
    try {
      const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena('f'.repeat(64), 'NuevaClave1234!'))
      expect(resultado).toEqual({ ok: false, error: ERROR_ENLACE_CADUCADO })
      expect(fetchFalso).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('cierra las sesiones abiertas antes con la contraseña anterior', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    const tokenAnterior = await crearSesion(id)
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await buscarSesionPorToken(hashToken(tokenAnterior))).toBeNull()
    expect(await contarSesiones(id)).toBe(1)
  })

  it('token ya usado: el segundo intento devuelve enlace caducado', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()
    await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'OtraClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_ENLACE_CADUCADO })
  })

  it('token inexistente: devuelve enlace caducado', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      restablecerContrasena(randomUUID(), 'NuevaClave1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_ENLACE_CADUCADO })
  })

  it('perfil inactivo: un token válido no permite fijar contraseña nueva (issue #8)', async () => {
    const { id, email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()
    await conTransaccionPropietario(async (client) => {
      await client.query('update usuarios set activo = false where id = $1', [id])
    })

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_ENLACE_CADUCADO })
    expect(await contarSesiones(id)).toBe(0)
  })
})

// Cubre la sub-issue 120.4 (issue #180): aceptarInvitacion() reutiliza el
// mismo mecanismo que restablecerContrasena() (token de un solo uso, tipo
// 'invitacion' en vez de 'recuperacion' — ver fijarContrasenaDesdeToken()
// en lib/actions/auth.ts).
describe('aceptarInvitacion', () => {
  it('token válido: fija el hash, crea sesión y consume el token', async () => {
    const { id, email } = await crearPerfilDePrueba(null)
    await enviarInvitacion(id, email, 'Entrenador de prueba')
    const token = tokenDelUltimoEmail()
    expect(sendMail.mock.calls[0][0].from.name).toBe((await obtenerClubActual()).nombre)
    expect(sendMail.mock.calls[0][0].html).toContain(`color:${(await obtenerColoresEmail()).primario};`)

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)

    const passwordHash = (await hashDeContrasenaDe(id))!
    expect(await verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })

  it('token ya usado: el segundo intento devuelve enlace caducado', async () => {
    const { id, email } = await crearPerfilDePrueba(null)
    await enviarInvitacion(id, email, 'Entrenador de prueba')
    const token = tokenDelUltimoEmail()
    await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'OtraClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
  })

  it('contraseña de menos de 8 caracteres: la rechaza sin consumir el token', async () => {
    const { id, email } = await crearPerfilDePrueba(null)
    await enviarInvitacion(id, email, 'Entrenador de prueba')
    const token = tokenDelUltimoEmail()

    const corta = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, '1234567'))

    expect(corta).toEqual({ ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' })
    expect(await contarSesiones(id)).toBe(0)
    expect(await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))).toEqual({ ok: true })
  })

  it('token inexistente: devuelve enlace caducado', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      aceptarInvitacion(randomUUID(), 'NuevaClave1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
  })

  it('un token de recuperación no sirve para aceptar una invitación', async () => {
    const { email } = await crearPerfilDePrueba(await hashPasswordCorrecta())
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
  })

  it('perfil desactivado antes de aceptar: el token no permite fijar contraseña', async () => {
    const { id, email } = await crearPerfilDePrueba(null)
    await enviarInvitacion(id, email, 'Entrenador de prueba')
    const token = tokenDelUltimoEmail()
    await conTransaccionPropietario(async (client) => {
      await client.query('update usuarios set activo = false where id = $1', [id])
    })

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
    expect(await contarSesiones(id)).toBe(0)
  })
})


// Feature #578: acción de la pantalla /acuse-privacidad. La lógica de quién
// queda cubierto está en tests/lib/acuseTextosLegales.test.ts; aquí, la
// sesión y la evidencia de red (IP/user agent de ipYUserAgentActuales()).
describe('registrarAcusePrivacidad', () => {
  it('sin sesión: devuelve no autenticado', async () => {
    const resultado = await almacenCookiePeticion.run('', () => registrarAcusePrivacidad('cualquiera'))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })

  it('registra el acuse del usuario de la sesión con su IP y user agent', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`, false)
    const cookie = `${NOMBRE_COOKIE_SESION}=${await crearSesion(id)}`
    const texto = await obtenerTextoLegalVigente('privacidad')

    const resultado = await almacenCookiePeticion.run(cookie, () => registrarAcusePrivacidad(texto!.id))

    expect(resultado).toEqual({ ok: true })
    const filas = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query(
        'select texto_legal_id, ip, user_agent, en_nombre_de_persona_id from aceptaciones_textos_legales where usuario_id = $1',
        [id]
      )
      return rows
    })
    expect(filas).toEqual([
      { texto_legal_id: texto!.id, ip: peticion.ip, user_agent: 'Navegador de prueba', en_nombre_de_persona_id: null },
    ])
  })
})
