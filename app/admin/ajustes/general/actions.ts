'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { validarDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'
import { esZonaHorariaValida } from '@/lib/zonaHoraria'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoGuardarAjustesGenerales =
  | { ok: true; duracionEntrenamientoMinutos: number; zonaHoraria: string }
  | { ok: false; error: string; errorDuracion?: string; errorZona?: string }

const ERROR_ZONA = 'Elige una zona horaria de la lista.'

/**
 * Guarda Ajustes › General (features #674 y #720). Solo `gestionarClub`.
 * La nueva duración solo afecta a los entrenamientos que se creen después.
 * La zona horaria cambia cómo se muestran todas las fechas y en qué zona se
 * crean los entrenamientos de los horarios planificados; los eventos ya
 * creados conservan su instante.
 */
export async function guardarAjustesGenerales(entrada: {
  duracionEntrenamientoMinutos: unknown
  zonaHoraria: unknown
}): Promise<ResultadoGuardarAjustesGenerales> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para cambiar la configuración del club.' }

  const validacion = validarDuracionEntrenamiento(entrada?.duracionEntrenamientoMinutos)
  const zona = entrada?.zonaHoraria
  const zonaValida = typeof zona === 'string' && esZonaHorariaValida(zona)
  if (!validacion.ok || !zonaValida) {
    return {
      ok: false,
      error: 'Revisa los campos marcados.',
      errorDuracion: validacion.ok ? undefined : validacion.error,
      errorZona: zonaValida ? undefined : ERROR_ZONA,
    }
  }

  try {
    const resultado = await conTransaccion(async (client) => {
      // Postgres tiene que conocerla también (`clubes_zona_horaria_valida`).
      const { rows } = await client.query<{ valida: boolean }>('select es_zona_horaria_valida($1) as valida', [zona])
      if (!rows[0].valida) return 'zona_desconocida' as const
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(
        `update clubes set duracion_entrenamiento_minutos = $1, zona_horaria = $2`,
        [validacion.minutos, zona]
      )
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
      return 'ok' as const
    }, usuarioId)
    if (resultado === 'zona_desconocida') return { ok: false, error: 'Revisa los campos marcados.', errorZona: ERROR_ZONA }
  } catch (error) {
    console.error('guardarAjustesGenerales:', datosSeguros(error))
    return { ok: false, error: 'No se han podido guardar los cambios. Inténtalo de nuevo.' }
  }

  // La zona llega a toda la app desde el layout raíz (ProveedorZonaClub).
  revalidatePath('/', 'layout')
  return { ok: true, duracionEntrenamientoMinutos: validacion.minutos, zonaHoraria: zona }
}
