'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { asignarCapitania, darDeAltaEnEquipo, reemplazarPosicionesDeportista } from '@/lib/db/equipoDeportistas'
import { esCapitania, type Capitania } from '@/lib/capitaniaEquipo'
import { errorDorsal } from '@/lib/dorsalCamiseta'
import { ERROR_NO_ADMIN, type ResultadoEquipoFicha } from './fichaEquipoComun'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

/** Resuelve el `equipo_id` de una fila de `equipo_deportistas`, para comprobar su temporada antes de escribir (issue #361). */
async function equipoDeEquipoDeportista(client: PoolClient, equipoDeportistaId: string): Promise<string | null> {
  const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from equipo_deportistas where id = $1', [equipoDeportistaId])
  return rows[0]?.equipo_id ?? null
}

export async function añadirDeportistaAEquipo(equipoId: string, personaId: string): Promise<ResultadoEquipoFicha> {
  const resultado = await accionConPermiso<ResultadoEquipoFicha>(
    'gestionarDeportivo',
    async (client) => {
      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      // Feature #638: darDeAltaEnEquipo rechaza un segundo equipo en la misma temporada.
      await darDeAltaEnEquipo(client, personaId, equipoId, null, [])
      return { ok: true }
    },
    opcionesAccion('No se ha podido añadir', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'Ese deportista ya está de alta en este equipo.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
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
  if (capitania !== undefined && capitania !== null && !esCapitania(capitania)) return { ok: false, error: 'Capitanía no válida.' }
  const errorDeDorsal = errorDorsal(dorsalCamiseta)
  if (errorDeDorsal) return { ok: false, error: errorDeDorsal }

  const resultado = await accionConPermiso<ResultadoEquipoFicha>(
    'gestionarDeportivo',
    async (client) => {
      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        'update equipo_deportistas set dorsal_camiseta = $1 where id = $2',
        [dorsalCamiseta, equipoDeportistaId]
      )

      await reemplazarPosicionesDeportista(client, equipoDeportistaId, posiciones)
      if (capitania !== undefined) await asignarCapitania(client, equipoDeportistaId, capitania)
      return { ok: true }
    },
    opcionesAccion('No se ha podido guardar', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'No puede haber una posición repetida ni más de una posición principal.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function darDeBajaDeportista(equipoDeportistaId: string): Promise<ResultadoEquipoFicha> {
  const resultado = await accionConPermiso<ResultadoEquipoFicha>(
    'gestionarDeportivo',
    async (client) => {
      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        'update equipo_deportistas set fecha_baja = current_date where id = $1 and fecha_baja is null',
        [equipoDeportistaId]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido dar de baja', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}
