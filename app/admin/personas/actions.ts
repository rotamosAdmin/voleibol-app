'use server'

import { randomUUID } from 'node:crypto'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarEsAdmin } from '@/lib/db/comprobarEsAdmin'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

export type ResultadoPersonas = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * Sustituye a `actualizarNombreEntrenador`/`actualizarNombreDeportista`/
 * `actualizarNombreFamilia` (issue #276): las tres eran idénticas salvo el
 * nombre — `usuarios.id` ya identifica a la persona sin ambigüedad, no hace
 * falta una función por rol. Amplía además a `telefono` (issue #276), a
 * `dni`/`emailContacto`/`direccion` (issue #280, migración
 * `add-datos-ampliados-personas`) y a `email` — el de login de `usuarios`
 * (issue #297: antes de la #280 era el único email editable desde aquí; la
 * #280 añadió `personas.email` como contacto opcional pero dejó sin forma
 * de editar el de login, que es el que de verdad hace falta poder cambiar).
 * `emailContacto` puede quedar vacío. Desde la issue #502, `email`/
 * `username` (el de login) también pueden quedar vacíos por separado — una
 * cuenta dada de alta solo con usuario no tiene email, y viceversa — pero
 * no los dos a la vez: lo impone el CHECK `usuarios_email_o_username_chk`
 * de la base de datos (más simple que repetir aquí esa comprobación).
 */
export async function actualizarDatosPersona(
  id: string,
  datos: {
    nombre: string
    email: string
    username?: string
    telefono: string
    dni: string
    emailContacto: string
    direccion: string
  }
): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const emailTrim = datos.email.trim()
  const usernameTrim = datos.username?.trim() ?? ''

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarEsAdmin(client))) return false

      await client.query(
        `update personas set nombre = $1, telefono = $2, dni = $3, email = $4, direccion = $5
           from usuarios where usuarios.persona_id = personas.id and usuarios.id = $6`,
        [
          datos.nombre.trim(),
          datos.telefono.trim() || null,
          datos.dni.trim() || null,
          datos.emailContacto.trim() || null,
          datos.direccion.trim() || null,
          id,
        ]
      )
      await client.query('update usuarios set email = nullif($1, \'\'), username = nullif($2, \'\') where id = $3', [
        emailTrim,
        usernameTrim,
        id,
      ])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string; constraint?: string }
    let mensaje = 'No se ha podido guardar: ' + pgError.message
    if (pgError.code === '23505') {
      mensaje =
        pgError.constraint === 'usuarios_email_unico'
          ? 'Ya existe otra cuenta con ese email. Elige uno distinto.'
          : pgError.constraint === 'usuarios_username_unico'
            ? 'Ya existe otra cuenta con ese nombre de usuario. Elige uno distinto.'
            : 'Ya existe otra persona con ese nombre. Elige uno distinto.'
    }
    if (pgError.code === '23514' && pgError.constraint === 'usuarios_email_o_username_chk') {
      mensaje = 'La cuenta necesita al menos un email o un nombre de usuario para poder entrar.'
    }
    return { ok: false, error: mensaje }
  }
}

/**
 * Foto de perfil de persona (issue #280). Sube a Storage vía service role
 * antes de tocar la base de datos — mismo motivo que `crearIncidencia()`
 * (sub-issue 120.5, issue #181): la policy de INSERT de `storage.objects`
 * exige `auth.role() = 'authenticated'`, inalcanzable para el cliente del
 * navegador.
 */
export async function subirFotoPersona(id: string, foto: File): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const supabaseAdmin = crearClienteSupabaseAdmin()
  const extension = foto.name.split('.').pop()
  const ruta = `${id}/${randomUUID()}.${extension}`
  const { error: errorSubida } = await supabaseAdmin.storage.from('personas').upload(ruta, foto)

  if (errorSubida) {
    return { ok: false, error: 'No se ha podido subir la foto: ' + errorSubida.message }
  }

  const fotoUrl = supabaseAdmin.storage.from('personas').getPublicUrl(ruta).data.publicUrl

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarEsAdmin(client))) return false

      await client.query(
        `update personas set foto_url = $1
           from usuarios where usuarios.persona_id = personas.id and usuarios.id = $2`,
        [fotoUrl, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar la foto: ' + (error as Error).message }
  }
}

/** Sustituye a `alternarActivoEntrenador`/`alternarActivoDeportista`/`alternarActivoFamilia` (issue #276). */
export async function alternarActivoPersona(id: string, activo: boolean): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarEsAdmin(client))) return false

      await client.query('update usuarios set activo = $1 where id = $2', [activo, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/**
 * Activa/desactiva una unidad familiar completa (issue #303): a diferencia
 * de `alternarActivoPersona`, una familia puede tener varios tutores (cada
 * uno con su propio `usuarios.id`), así que no hay un único id de usuario
 * que alternar — se actualiza `familias.activo` y, en cascada, el `activo`
 * de todos los tutores vinculados, en la misma transacción.
 */
export async function alternarActivoFamilia(familiaId: string, activo: boolean): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarEsAdmin(client))) return false

      await client.query('update familias set activo = $1 where id = $2', [activo, familiaId])
      await client.query(
        `update usuarios set activo = $1
           from familia_tutores ft
          where ft.persona_id = usuarios.persona_id and ft.familia_id = $2`,
        [activo, familiaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/** Sustituye a `enviarEnlaceRestablecerContrasena{Entrenador,Deportista,Familia}` (issue #276). */
export async function enviarEnlaceRestablecerContrasenaPersona(email: string): Promise<ResultadoPersonas> {
  try {
    await enviarEnlaceRecuperacion(email)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar el enlace: ' + (error as Error).message }
  }
}
