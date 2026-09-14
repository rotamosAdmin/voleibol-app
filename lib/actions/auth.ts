'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { hashContrasena, verificarContrasena } from '@/lib/auth/contrasena'
import { crearSesion, destruirSesion } from '@/lib/auth/sesion'
import { consumirToken, type TipoTokenCredencial } from '@/lib/auth/tokens'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import {
  comprobarAccesoBloqueadoPorEmail,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'

const ERROR_CREDENCIALES = 'Email o contraseña incorrectos.'
const ERROR_ENLACE_CADUCADO =
  'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".'
const ERROR_INVITACION_CADUCADA =
  'No se ha podido activar la cuenta. El enlace puede haber caducado — pide al administrador que te invite de nuevo.'

export type ResultadoAuth = { ok: true } | { ok: false; error: string }

/** Usada por BotonCerrarSesion.tsx y BotonCerrarSesionAdmin.tsx (código idéntico antes de la #118). */
export async function cerrarSesion(): Promise<void> {
  await destruirSesion()
}

export async function iniciarSesion(email: string, contrasena: string): Promise<ResultadoAuth> {
  const perfil = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string; password_hash: string | null }>(
      'select id, password_hash from usuarios where email ilike $1 limit 1',
      [email.trim()]
    )
    return rows[0] ?? null
  })

  // Un password_hash NULL (perfil todavía no restablecido tras la migración
  // de identidad, issue #120) es siempre credenciales inválidas — mismo
  // mensaje genérico que cualquier otro fallo de verificación.
  if (!perfil || !perfil.password_hash || !verificarContrasena(contrasena, perfil.password_hash)) {
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  // Un perfil desactivado no debe poder entrar aunque la contraseña sea
  // correcta, con el mismo mensaje que unas credenciales incorrectas
  // (issue #8).
  const bloqueado = await comprobarBloqueoTrasLogin(perfil.id)
  if (bloqueado) {
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  await crearSesion(perfil.id)

  // Issue #275: única fuente fiable de "última actividad" — sesiones_autenticacion
  // no sirve porque destruirSesion() borra la fila al hacer logout.
  await conTransaccion(async (client) => {
    await client.query('update usuarios set ultimo_login_en = now() where id = $1', [perfil.id])
  }, perfil.id)

  return { ok: true }
}

export async function solicitarRecuperacion(email: string): Promise<void> {
  const trimmed = email.trim()
  if (!trimmed) return

  // Un perfil desactivado no debe recibir el correo, pero la pantalla debe
  // mostrar el mismo mensaje de éxito genérico para cualquier email (issue
  // #8). Si la comprobación falla por cualquier motivo, se trata como "no
  // bloqueado" y se sigue con el envío normal — restablecer-contraseña
  // vuelve a comprobar `activo` antes de permitir fijar la contraseña, así
  // que no depende solo de este paso.
  let bloqueado = false
  try {
    bloqueado = await comprobarAccesoBloqueadoPorEmail(trimmed)
  } catch {
    bloqueado = false
  }

  if (!bloqueado) {
    await enviarEnlaceRecuperacion(trimmed)
  }
}

// Compartida por restablecerContrasena() (token 'recuperacion') y
// aceptarInvitacion() (token 'invitacion', sub-issue 120.4) — ambas
// consumen un token de un solo uso, comprueban que el perfil no esté
// desactivado, fijan la contraseña y abren sesión directamente.
async function fijarContrasenaDesdeToken(
  token: string,
  tipo: TipoTokenCredencial,
  nuevaContrasena: string,
  errorGenerico: string
): Promise<ResultadoAuth> {
  const perfilId = await consumirToken(token, tipo)
  if (!perfilId) {
    return { ok: false, error: errorGenerico }
  }

  const bloqueado = await perfilEstaBloqueado(perfilId)
  if (bloqueado) {
    return { ok: false, error: errorGenerico }
  }

  await conTransaccion(async (client) => {
    await client.query('update usuarios set password_hash = $1 where id = $2', [
      hashContrasena(nuevaContrasena),
      perfilId,
    ])
  }, perfilId)

  await crearSesion(perfilId)
  return { ok: true }
}

export async function restablecerContrasena(token: string, nuevaContrasena: string): Promise<ResultadoAuth> {
  return fijarContrasenaDesdeToken(token, 'recuperacion', nuevaContrasena, ERROR_ENLACE_CADUCADO)
}

export async function aceptarInvitacion(token: string, contrasena: string): Promise<ResultadoAuth> {
  return fijarContrasenaDesdeToken(token, 'invitacion', contrasena, ERROR_INVITACION_CADUCADA)
}
