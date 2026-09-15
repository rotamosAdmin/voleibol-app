'use server'

import { randomUUID } from 'node:crypto'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

export type ResultadoPersonas = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * Sustituye a `actualizarNombreEntrenador`/`actualizarNombreJugador`/
 * `actualizarNombreFamilia` (issue #276): las tres eran idénticas salvo el
 * nombre — `usuarios.id` ya identifica a la persona sin ambigüedad, no hace
 * falta una función por rol. Amplía además a `telefono` (issue #276) y a
 * `dni`/`email`/`direccion` (issue #280, migración
 * `add-datos-ampliados-personas`) — este `email` es el contacto propio de
 * la persona, independiente del email de login de `usuarios`.
 */
export async function actualizarDatosPersona(
  id: string,
  datos: { nombre: string; telefono: string; dni: string; email: string; direccion: string }
): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `update personas set nombre = $1, telefono = $2, dni = $3, email = $4, direccion = $5
           from usuarios where usuarios.persona_id = personas.id and usuarios.id = $6`,
        [
          datos.nombre.trim(),
          datos.telefono.trim() || null,
          datos.dni.trim() || null,
          datos.email.trim() || null,
          datos.direccion.trim() || null,
          id,
        ]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe otra persona con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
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
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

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

/** Sustituye a `alternarActivoEntrenador`/`alternarActivoJugador`/`alternarActivoFamilia` (issue #276). */
export async function alternarActivoPersona(id: string, activo: boolean): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update usuarios set activo = $1 where id = $2', [activo, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/** Sustituye a `enviarEnlaceRestablecerContrasena{Entrenador,Jugador,Familia}` (issue #276). */
export async function enviarEnlaceRestablecerContrasenaPersona(email: string): Promise<ResultadoPersonas> {
  try {
    await enviarEnlaceRecuperacion(email)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar el enlace: ' + (error as Error).message }
  }
}
