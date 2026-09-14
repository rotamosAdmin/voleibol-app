'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'

export type ResultadoPersonas = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * Sustituye a `actualizarNombreEntrenador`/`actualizarNombreJugador`/
 * `actualizarNombreFamilia` (issue #276): las tres eran idénticas salvo el
 * nombre — `usuarios.id` ya identifica a la persona sin ambigüedad, no hace
 * falta una función por rol. Amplía además a `telefono` (nuevo, migración
 * `add-telefono-personas`).
 */
export async function actualizarDatosPersona(
  id: string,
  datos: { nombre: string; telefono: string }
): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `update personas set nombre = $1, telefono = $2
           from usuarios where usuarios.persona_id = personas.id and usuarios.id = $3`,
        [datos.nombre.trim(), datos.telefono.trim() || null, id]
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
