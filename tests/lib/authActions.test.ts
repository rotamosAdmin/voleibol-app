import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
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
import { verificarContrasena } from '@/lib/auth/contrasena'
import { hashContrasena } from '@/lib/auth/contrasena'
import { crearSesion, NOMBRE_COOKIE_SESION } from '@/lib/auth/sesion'
import { CONTRASENA_INICIAL_POR_DEFECTO } from '@/lib/auth/constantesAuth'
import { obtenerClubActual } from '@/lib/club'
import { obtenerTextoLegalVigente } from '@/lib/textosLegales'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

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
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
  ipYUserAgentActuales: async () => ({ ip: '198.51.100.4', userAgent: 'Navegador de prueba' }),
}))

// El factory de vi.mock() no puede cerrar sobre variables externas (se eleva
// por encima de los imports), así que el spy se conecta aquí, una vez
// importado el módulo ya mockeado (mismo patrón que tests/lib/notificarIncidencia.test.ts).
const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as any)

const ERROR_CREDENCIALES = 'Email/usuario o contraseña incorrectos.'
const ERROR_ENLACE_CADUCADO =
  'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".'
const ERROR_INVITACION_CADUCADA =
  'No se ha podido activar la cuenta. El enlace puede haber caducado — pide al administrador que te invite de nuevo.'
const PASSWORD_CORRECTA = 'Correcta1234!'

beforeEach(() => {
  sendMail.mockClear()
})

async function crearPerfilDePrueba(
  passwordHash: string | null,
  activo = true
): Promise<{ id: string; email: string }> {
  const email = `iniciar-sesion-${randomUUID()}@test.local`
  const id = await conTransaccionPropietario(async (client) => {
    const { rows: personaRows } = await client.query<{ id: string }>(
      'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
      [email]
    )
    const { rows } = await client.query<{ id: string }>(
      'insert into usuarios (persona_id, email, password_hash, activo) values ($1, $2, $3, $4) returning id',
      [personaRows[0].id, email, passwordHash, activo]
    )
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

async function crearPerfilConUsername(username: string, debeCambiarContrasena = true): Promise<{ id: string }> {
  const id = await conTransaccionPropietario(async (client) => {
    const { rows: personaRows } = await client.query<{ id: string }>(
      'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
      [username]
    )
    const { rows } = await client.query<{ id: string }>(
      `insert into usuarios (persona_id, username, password_hash, debe_cambiar_contrasena)
       values ($1, $2, $3, $4) returning id`,
      [personaRows[0].id, username, hashContrasena(CONTRASENA_INICIAL_POR_DEFECTO), debeCambiarContrasena]
    )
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
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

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
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  it('con credenciales correctas actualiza ultimo_login_en (issue #275)', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))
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
      await client.query('update usuarios set password_hash = $1 where id = $2', [hashContrasena(PASSWORD_CORRECTA), id])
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

  it('una cuenta solo-usuario puede entrar con la contraseña inicial por defecto', async () => {
    const username = `usuario-${randomUUID()}`
    const { id } = await crearPerfilConUsername(username)

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(username, CONTRASENA_INICIAL_POR_DEFECTO))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  // Bugfix #651: el identificador se compara sin mayúsculas pero literal —
  // `_`/`%` no son comodines (antes `ilike`).
  it('el email con otras mayúsculas sigue entrando', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email.toUpperCase(), PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)
  })

  it('un email con `_` o `%` como comodín no entra en la cuenta que coincidiría con el patrón', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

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
      iniciarSesion(username.replace('-', '_'), CONTRASENA_INICIAL_POR_DEFECTO)
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)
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

    expect(resultado).toEqual({ ok: false, error: 'No autenticado.' })
  })

  it('contraseña demasiado corta: no actualiza nada', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('abc'))

    expect(resultado).toEqual({ ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' })
    expect(await debeCambiarContrasenaDe(id)).toBe(true)
  })

  it('igual a la contraseña inicial por defecto: la rechaza', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial(CONTRASENA_INICIAL_POR_DEFECTO))

    expect(resultado).toEqual({
      ok: false,
      error: `La nueva contraseña no puede ser "${CONTRASENA_INICIAL_POR_DEFECTO}".`,
    })
    expect(await debeCambiarContrasenaDe(id)).toBe(true)
  })

  it('contraseña válida y distinta: la fija y quita la marca de cambio obligatorio', async () => {
    const { id } = await crearPerfilConUsername(`usuario-${randomUUID()}`)
    const cookie = await sesionComo(id)

    const resultado = await almacenCookiePeticion.run(cookie, () => cambiarContrasenaInicial('NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await debeCambiarContrasenaDe(id)).toBe(false)

    const passwordHash = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ password_hash: string }>('select password_hash from usuarios where id = $1', [id])
      return rows[0].password_hash
    })
    expect(verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })
})

describe('solicitarRecuperacion', () => {
  it('perfil activo: envía un email con un enlace de recuperación', async () => {
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    await solicitarRecuperacion(email)

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].from).toContain((await obtenerClubActual()).nombre)
    expect(tokenDelUltimoEmail()).toMatch(/^[0-9a-f]{64}$/)
  })

  it('perfil inactivo: no envía ningún email (issue #8)', async () => {
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA), false)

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
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    await solicitarRecuperacion(email.replace('-', '_'))
    await solicitarRecuperacion(`${email.slice(0, 20)}%`)

    expect(sendMail).not.toHaveBeenCalled()
  })

  it('el email con otras mayúsculas sigue recibiendo el enlace', async () => {
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    await solicitarRecuperacion(email.toUpperCase())

    expect(sendMail).toHaveBeenCalledTimes(1)
  })
})

describe('restablecerContrasena', () => {
  it('token válido: actualiza el hash, crea sesión y consume el token', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))
    await solicitarRecuperacion(email)
    const token = tokenDelUltimoEmail()

    const resultado = await almacenCookiePeticion.run('', () => restablecerContrasena(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)

    const passwordHash = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ password_hash: string }>(
        'select password_hash from usuarios where id = $1',
        [id]
      )
      return rows[0].password_hash
    })
    expect(verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })

  it('token ya usado: el segundo intento devuelve enlace caducado', async () => {
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))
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
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))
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
    expect(sendMail.mock.calls[0][0].from).toContain((await obtenerClubActual()).nombre)

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)

    const passwordHash = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ password_hash: string }>(
        'select password_hash from usuarios where id = $1',
        [id]
      )
      return rows[0].password_hash
    })
    expect(verificarContrasena('NuevaClave1234!', passwordHash)).toBe(true)
  })

  it('token ya usado: el segundo intento devuelve enlace caducado', async () => {
    const { id, email } = await crearPerfilDePrueba(null)
    await enviarInvitacion(id, email, 'Entrenador de prueba')
    const token = tokenDelUltimoEmail()
    await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'OtraClave1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
  })

  it('token inexistente: devuelve enlace caducado', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      aceptarInvitacion(randomUUID(), 'NuevaClave1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_INVITACION_CADUCADA })
  })

  it('un token de recuperación no sirve para aceptar una invitación', async () => {
    const { email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))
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

    expect(resultado).toEqual({ ok: false, error: 'No autenticado.' })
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
      { texto_legal_id: texto!.id, ip: '198.51.100.4', user_agent: 'Navegador de prueba', en_nombre_de_persona_id: null },
    ])
  })
})
