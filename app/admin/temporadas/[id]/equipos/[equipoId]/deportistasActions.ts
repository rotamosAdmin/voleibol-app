'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { asignarCapitania, darDeAltaEnEquipo, reemplazarPosicionesDeportista } from '@/lib/db/equipoDeportistas'
import { esCapitania, type Capitania } from '@/lib/capitaniaEquipo'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { ERROR_NO_ADMIN, type ResultadoEquipoFicha } from './fichaEquipoComun'

/** Resuelve el `equipo_id` de una fila de `equipo_deportistas`, para comprobar su temporada antes de escribir (issue #361). */
async function equipoDeEquipoDeportista(client: PoolClient, equipoDeportistaId: string): Promise<string | null> {
  const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from equipo_deportistas where id = $1', [equipoDeportistaId])
  return rows[0]?.equipo_id ?? null
}

export async function añadirDeportistaAEquipo(equipoId: string, personaId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      // Feature #638: darDeAltaEnEquipo rechaza un segundo equipo en la misma temporada.
      await darDeAltaEnEquipo(client, personaId, equipoId, null, [])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ese deportista ya está de alta en este equipo.'
          : 'No se ha podido añadir: ' + pgError.message,
    }
  }
}

export async function guardarDorsalYPosicionesDeportista(
  equipoDeportistaId: string,
  dorsalCamiseta: number | null,
  posiciones: { posicion: string; esPrincipal: boolean }[],
  // Feature #640: si otra alta activa del equipo tenía el cargo, se le quita
  // (se transfiere). Sin indicar (`undefined`, p. ej. desde la ficha del
  // deportista) no se toca.
  capitania?: Capitania | null
): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (capitania !== undefined && capitania !== null && !esCapitania(capitania)) return { ok: false, error: 'Capitanía no válida.' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update equipo_deportistas set dorsal_camiseta = $1 where id = $2',
        [dorsalCamiseta, equipoDeportistaId]
      )

      await reemplazarPosicionesDeportista(client, equipoDeportistaId, posiciones)
      if (capitania !== undefined) await asignarCapitania(client, equipoDeportistaId, capitania)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'No puede haber una posición repetida ni más de una posición principal.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

export async function darDeBajaDeportista(equipoDeportistaId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update equipo_deportistas set fecha_baja = current_date where id = $1 and fecha_baja is null',
        [equipoDeportistaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido dar de baja: ' + (error as Error).message }
  }
}
