'use server'

// Autenticación: el login y la recuperación no tienen sesión, y el cambio de
// contraseña inicial y el acuse de privacidad se piden antes de cualquier
// permiso de rol. Sin permiso que comprobar: no pasa por accion.ts.

import { randomBytes } from 'node:crypto'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashContrasena, necesitaRehash, verificarContrasena } from '@/lib/auth/contrasena'
import { fijarContrasenaUsuario, leerHashContrasena } from '@/lib/auth/credenciales'
import {
  admitirSolicitudRecuperacion,
  claveLogin,
  loginBloqueado,
  olvidarFallosLogin,
  registrarFalloLogin,
} from '@/lib/auth/limiteIntentos'
import {
  destruirSesion,
  obtenerSesionActual,
  obtenerUsuarioActual,
  revocarAccesosUsuario,
  tokenHashSesionActual,
} from '@/lib/auth/sesion'
import { validarContrasenaNueva } from '@/lib/auth/validarContrasena'
import { comprobarContrasenaElegida } from '@/lib/auth/contrasenaFiltrada'
import { consumirToken, tokenVigente, type TipoTokenCredencial } from '@/lib/auth/tokens'
import { enviarEnlaceRecuperacion, registrarSolicitudRestablecimiento } from '@/lib/auth/recuperacion'
import { registrarAcuse } from '@/lib/acuseTextosLegales'
import { aprobarCambioEmail, confirmarCambioEmail } from '@/lib/auth/cambioEmail'
import { ipYUserAgentActuales } from '@/lib/origenPeticion'
import {
  buscarCuentaParaRecuperacion,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'
import { ERROR_SESION_CADUCADA } from '@/lib/actions/erroresBD'
import {
  abrirSesionTrasCredenciales,
  completarVerificacion,
  descartarVerificacionPendiente,
  usuarioConVerificacionPendiente,
} from '@/lib/auth/verificacionPendiente'
import { comprobarCodigoConLimite } from '@/lib/auth/segundoFactor'

const ERROR_CREDENCIALES = 'Email/usuario o contraseña incorrectos.'
const ERROR_ENLACE_CADUCADO =
  'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".'
const ERROR_INVITACION_CADUCADA =
  'No se ha podido activar la cuenta. El enlace puede haber caducado — pide al administrador que te invite de nuevo.'
const ERROR_VERIFICACION_CADUCADA = 'Han pasado demasiados minutos. Vuelve a iniciar sesión.'
const ERROR_CODIGO = 'El código no es correcto o ya se ha usado.'

/** `segundoFactor`: las credenciales valen, pero falta el código de la verificación en dos pasos (/verificar-codigo). */
export type ResultadoAuth = { ok: true; segundoFactor?: true } | { ok: false; error: string }

/**
 * «Cerrar sesión»: menú del avatar (`usuarioCabecera` en lib/cuentaPropia.ts,
 * que la pasa a MenuUsuario), pantalla «Más» de Administración
 * (app/admin/mas/FilaCerrarSesionMas.tsx) y app/sin-acceso/EstadoSinAcceso.tsx.
 */
export async function cerrarSesion(): Promise<void> {
  await destruirSesion()
}

export async function iniciarSesion(
  identificador: string,
  contrasena: string,
  recordarme = true
): Promise<ResultadoAuth> {
  // Un único campo acepta email o nombre de usuario (issue #502, mockup
  // docs/mockups/Login/Login.png) — se prueban ambas columnas a la vez.
  const perfil = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; password_hash: string | null }>(
      `select u.id, c.password_hash
         from usuarios_completos u
         left join credenciales_usuario c on c.usuario_id = u.id
        where lower(u.email) = lower($1) or lower(u.username) = lower($1)
        limit 1`,
      [identificador.trim()]
    )
    return rows[0] ?? null
  })

  // Límite de intentos (techdebt #654): bloqueada la cuenta o la IP, el
  // mismo mensaje que unas credenciales incorrectas, sin mirar la contraseña.
  const clave = claveLogin(perfil?.id ?? null, identificador)
  const { ip } = await ipYUserAgentActuales()
  if (await loginBloqueado(clave, ip)) {
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  // Un password_hash NULL (invitación sin aceptar o cuenta que solo entra con
  // Google) es siempre credenciales inválidas — mismo
  // mensaje genérico que cualquier otro fallo de verificación. Sin perfil o
  // sin hash se verifica igualmente contra uno ficticio (techdebt #654): sin
  // scrypt, responder antes delataría que la cuenta no existe.
  const contrasenaValida = await verificarContrasena(contrasena, perfil?.password_hash ?? (await hashFicticio()))
  if (!perfil || !perfil.password_hash || !contrasenaValida) {
    await registrarFalloLogin(clave, ip, perfil?.id ?? null)
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  // Un perfil desactivado no debe poder entrar aunque la contraseña sea
  // correcta, con el mismo mensaje que unas credenciales incorrectas
  // (issue #8).
  const bloqueado = await comprobarBloqueoTrasLogin(perfil.id)
  if (bloqueado) {
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  // Un hash con parámetros de scrypt más débiles que los actuales se
  // sustituye ahora, que se tiene la contraseña en claro (techdebt #1042).
  if (necesitaRehash(perfil.password_hash)) {
    const hashNuevo = await hashContrasena(contrasena)
    await conTransaccionSistema((client) => fijarContrasenaUsuario(client, perfil.id, hashNuevo, null))
  }

  // Con la verificación en dos pasos (techdebt #1056), los fallos se olvidan
  // al acertar el código, no la contraseña: si no, quien la conoce probaría
  // códigos sin que nunca llegara el bloqueo.
  const paso = await abrirSesionTrasCredenciales(perfil.id, recordarme)
  if (paso === 'sesion') await olvidarFallosLogin(perfil.id, false)
  return paso === 'segundo_factor' ? { ok: true, segundoFactor: true } : { ok: true }
}

/**
 * Segundo paso del login (/verificar-codigo, techdebt #1056): el código de
 * la app o uno de recuperación de la cuenta que acaba de dar su contraseña,
 * con el mismo límite de intentos que el login (`comprobarCodigoConLimite`).
 * Sin login a medias no hace nada.
 */
export async function verificarSegundoFactor(codigo: string): Promise<ResultadoAuth> {
  const usuarioId = await usuarioConVerificacionPendiente()
  if (!usuarioId) return { ok: false, error: ERROR_VERIFICACION_CADUCADA }
  if (!(await comprobarCodigoConLimite(usuarioId, codigo))) return { ok: false, error: ERROR_CODIGO }

  // Desactivada mientras escribía el código: el mismo mensaje que si caduca.
  if ((await perfilEstaBloqueado(usuarioId)) || !(await completarVerificacion(usuarioId))) {
    return { ok: false, error: ERROR_VERIFICACION_CADUCADA }
  }
  await olvidarFallosLogin(usuarioId, false)
  return { ok: true }
}

/** «Volver al inicio de sesión» desde /verificar-codigo: anula el login a medias. */
export async function cancelarSegundoFactor(): Promise<void> {
  await descartarVerificacionPendiente()
}

// Hash de una contraseña aleatoria que nadie conoce, calculado una vez por
// proceso: solo sirve para que verificarContrasena() tarde lo mismo exista o
// no la cuenta.
let hashFicticioEnCache: Promise<string> | null = null
function hashFicticio(): Promise<string> {
  hashFicticioEnCache ??= hashContrasena(randomBytes(16).toString('hex'))
  return hashFicticioEnCache
}

export async function solicitarRecuperacion(identificador: string): Promise<void> {
  const trimmed = identificador.trim()
  if (!trimmed) return

  // Límite de intentos (techdebt #654): pasado el máximo de solicitudes por
  // email/usuario o por IP, no se envía nada, con el mismo mensaje de éxito
  // genérico.
  const { ip } = await ipYUserAgentActuales()
  if (!(await admitirSolicitudRecuperacion(trimmed, ip))) return

  // Un único campo acepta email o nombre de usuario, como el login (feature
  // #646). Un perfil desactivado no debe recibir el correo, pero la pantalla
  // debe mostrar el mismo mensaje de éxito genérico para cualquier
  // identificador (issue #8). Si la comprobación falla por cualquier motivo,
  // no se hace nada — la pantalla muestra igualmente el mensaje genérico.
  const cuenta = await buscarCuentaParaRecuperacion(trimmed).catch(() => null)
  if (!cuenta || cuenta.bloqueado) return

  // Sin ningún email al que enviar el enlace (ni propio, ni de contacto, ni
  // de sus tutores), la petición queda como solicitud en Operaciones para
  // que el club genere una contraseña temporal (feature #646).
  if (!(await enviarEnlaceRecuperacion(cuenta.personaId))) {
    await registrarSolicitudRestablecimiento(cuenta.personaId)
  }
}

// Compartida por restablecerContrasena() (token 'recuperacion') y
// aceptarInvitacion() (token 'invitacion') — ambas
// consumen un token de un solo uso, comprueban que el perfil no esté
// desactivado, fijan la contraseña, cierran cualquier otra sesión abierta y
// enlace pendiente y abren una nueva sesión directamente. La contraseña se
// valida antes de consumir el token, para que un error no gaste el enlace; la
// consulta de contraseñas filtradas, solo con un enlace vigente, para que
// nadie la pueda lanzar en bucle sin uno.
async function fijarContrasenaDesdeToken(
  token: string,
  tipo: TipoTokenCredencial,
  nuevaContrasena: string,
  errorGenerico: string
): Promise<ResultadoAuth> {
  const errorContrasena = validarContrasenaNueva(nuevaContrasena)
  if (errorContrasena) {
    return { ok: false, error: errorContrasena }
  }

  if (!(await tokenVigente(token, tipo))) {
    return { ok: false, error: errorGenerico }
  }
  const errorFiltrada = await comprobarContrasenaElegida(nuevaContrasena)
  if (errorFiltrada) {
    return { ok: false, error: errorFiltrada }
  }

  const perfilId = await consumirToken(token, tipo)
  if (!perfilId) {
    return { ok: false, error: errorGenerico }
  }

  const bloqueado = await perfilEstaBloqueado(perfilId)
  if (bloqueado) {
    return { ok: false, error: errorGenerico }
  }

  const passwordHash = await hashContrasena(nuevaContrasena)
  await conTransaccionSistema((client) => fijarContrasenaUsuario(client, perfilId, passwordHash, null))
  await revocarAccesosUsuario(perfilId)

  // Quien fija la contraseña con un enlace enviado al email de la cuenta es
  // su dueña: se le quitan los bloqueos del login (techdebt #654). Con la
  // verificación en dos pasos, el email no basta para entrar ni para quitar
  // los bloqueos: falta el código (techdebt #1056).
  const paso = await abrirSesionTrasCredenciales(perfilId)
  if (paso === 'sesion') await olvidarFallosLogin(perfilId, true)
  return paso === 'segundo_factor' ? { ok: true, segundoFactor: true } : { ok: true }
}

export async function restablecerContrasena(token: string, nuevaContrasena: string): Promise<ResultadoAuth> {
  return fijarContrasenaDesdeToken(token, 'recuperacion', nuevaContrasena, ERROR_ENLACE_CADUCADO)
}

export async function aceptarInvitacion(token: string, contrasena: string): Promise<ResultadoAuth> {
  return fijarContrasenaDesdeToken(token, 'invitacion', contrasena, ERROR_INVITACION_CADUCADA)
}

// /aprobar-cambio-email y /confirmar-email (features #675 y #1084): los dos
// pasos de un cambio de email — lo aprueba el buzón de quien lo pidió y lo
// confirma la dirección nueva. Con un botón, no al abrir el enlace, para que
// los escáneres de enlaces del correo no gasten el token.
export async function aprobarCambioEmailDesdeEnlace(token: string): Promise<ResultadoAuth> {
  return aprobarCambioEmail(token)
}

export async function confirmarEmailDesdeEnlace(token: string): Promise<ResultadoAuth> {
  return confirmarCambioEmail(token)
}

// Pantalla obligatoria tras el primer login de una cuenta dada de alta solo
// con usuario/contraseña (issue #502): fija la contraseña propia y quita la
// marca que proxy.ts usa para bloquear cualquier otra pantalla. Solo con esa
// marca (techdebt #1042): sin ella, cambiar la contraseña pide el enlace del
// email, no basta con tener la sesión abierta.
export async function cambiarContrasenaInicial(nuevaContrasena: string): Promise<ResultadoAuth> {
  const sesion = await obtenerSesionActual()
  if (!sesion?.activo || !sesion.debeCambiarContrasena) {
    return { ok: false, error: ERROR_SESION_CADUCADA }
  }
  const { usuarioId } = sesion

  const errorContrasena = await comprobarContrasenaElegida(nuevaContrasena)
  if (errorContrasena) {
    return { ok: false, error: errorContrasena }
  }

  // Features #646/#647: la contraseña actual es una temporal generada por el
  // club (al darla de alta o al restablecerla) — no vale quedarse con ella.
  // Se cierran las demás sesiones abiertas con la temporal y los enlaces
  // pendientes; la sesión actual sigue.
  const passwordHash = await hashContrasena(nuevaContrasena)
  const tokenHashActual = await tokenHashSesionActual()
  // Como sistema: las credenciales y la marca `debe_cambiar_contrasena` no
  // las toca una cuenta (techdebt #1041); la sesión ya se ha comprobado arriba.
  const resultado = await conTransaccionSistema(async (client) => {
    const actual = await leerHashContrasena(client, usuarioId)
    if (actual && (await verificarContrasena(nuevaContrasena, actual))) {
      return { ok: false as const, error: 'La nueva contraseña debe ser distinta de la que te han dado.' }
    }

    await fijarContrasenaUsuario(client, usuarioId, passwordHash, false)
    return { ok: true as const }
  })
  if (resultado.ok) await revocarAccesosUsuario(usuarioId, tokenHashActual)
  return resultado
}

// Pantalla obligatoria /acuse-privacidad (feature #578, épica #572): registra
// el acuse de la versión de la política que se le mostró, con IP y user
// agent como evidencia. Al no quedar nada pendiente, proxy.ts deja de
// bloquear el resto de la app.
export async function registrarAcusePrivacidad(textoLegalId: string): Promise<ResultadoAuth> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return { ok: false, error: ERROR_SESION_CADUCADA }
  }

  const { ip, userAgent } = await ipYUserAgentActuales()
  return conTransaccion(
    (client) => registrarAcuse(client, { usuarioId, textoLegalId, ip, userAgent }),
    usuarioId
  )
}
