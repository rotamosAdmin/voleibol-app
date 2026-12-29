'use server'

import { revalidatePath } from 'next/cache'
import { accionConPermiso } from '@/lib/actions/accion'
import { validarDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'
import { configuracionMarcador, ERROR_MARCADOR_SIN_CONFIGURAR } from '@/lib/marcador/configuracion'
import { esZonaHorariaValida } from '@/lib/zonaHoraria'

export type ResultadoGuardarAjustesGenerales =
  | { ok: true; duracionEntrenamientoMinutos: number; zonaHoraria: string; marcadorDirecto: boolean }
  | { ok: false; error: string; errorDuracion?: string; errorZona?: string }

const ERROR_ZONA = 'Elige una zona horaria de la lista.'

/**
 * Guarda Ajustes › General (features #674 y #720). Solo `gestionarClub`.
 * La nueva duración solo afecta a los entrenamientos que se creen después.
 * La zona horaria cambia cómo se muestran todas las fechas y en qué zona se
 * crean los entrenamientos de los horarios planificados; los eventos ya
 * creados conservan su instante. El marcador en directo (feature #1108) no se
 * puede activar en una instalación sin la conexión configurada.
 */
export async function guardarAjustesGenerales(entrada: {
  duracionEntrenamientoMinutos: unknown
  zonaHoraria: unknown
  marcadorDirecto: unknown
}): Promise<ResultadoGuardarAjustesGenerales> {
  const validacion = validarDuracionEntrenamiento(entrada?.duracionEntrenamientoMinutos)
  const zona = entrada?.zonaHoraria
  const zonaValida = typeof zona === 'string' && esZonaHorariaValida(zona)
  const marcadorDirecto = entrada?.marcadorDirecto
  if (!validacion.ok || !zonaValida || typeof marcadorDirecto !== 'boolean') {
    return {
      ok: false,
      error: 'Revisa los campos marcados.',
      errorDuracion: validacion.ok ? undefined : validacion.error,
      errorZona: zonaValida ? undefined : ERROR_ZONA,
    }
  }

  const resultado = await accionConPermiso<ResultadoGuardarAjustesGenerales>(
    'gestionarClub',
    async (client) => {
      // Postgres tiene que conocerla también (`clubes_zona_horaria_valida`).
      const { rows } = await client.query<{ valida: boolean }>('select es_zona_horaria_valida($1) as valida', [zona])
      if (!rows[0].valida) return { ok: false, error: 'Revisa los campos marcados.', errorZona: ERROR_ZONA }
      if (marcadorDirecto && !configuracionMarcador()) {
        // Ya activado y sin variables: se conserva; lo que no se puede es activarlo.
        const actual = await client.query<{ activado: boolean }>('select marcador_directo as activado from clubes')
        if (!actual.rows[0].activado) return { ok: false, error: ERROR_MARCADOR_SIN_CONFIGURAR }
      }
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(
        `update clubes set duracion_entrenamiento_minutos = $1, zona_horaria = $2, marcador_directo = $3`,
        [validacion.minutos, zona, marcadorDirecto]
      )
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
      return { ok: true, duracionEntrenamientoMinutos: validacion.minutos, zonaHoraria: zona, marcadorDirecto }
    },
    { contexto: 'guardarAjustesGenerales:', errorSinPermiso: 'No tienes permiso para cambiar la configuración del club.' }
  )
  if (!resultado.ok) return resultado

  // La zona llega a toda la app desde el layout raíz (ProveedorZonaClub).
  revalidatePath('/', 'layout')
  return resultado
}
