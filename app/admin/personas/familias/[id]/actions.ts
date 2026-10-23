'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { darDeAltaEnEquipo } from '@/lib/db/equipoDeportistas'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

export type ResultadoFamilia = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'No tienes permiso para hacer esto.'

/**
 * Marca un tutor como contacto principal de su familia (issue #303) — el
 * índice único parcial `familia_tutores_un_contacto_principal` exige como
 * máximo un contacto principal por familia, así que hay que desmarcar al
 * resto en la misma transacción antes de marcar el nuevo.
 */
export async function marcarContactoPrincipal(familiaId: string, personaId: string): Promise<ResultadoFamilia> {
  const resultado = await accionConPermiso<ResultadoFamilia>(
    'gestionarPersonas',
    async (client) => {
      await client.query('update familia_tutores set es_contacto_principal = false where familia_id = $1', [familiaId])
      await client.query(
        'update familia_tutores set es_contacto_principal = true where familia_id = $1 and persona_id = $2',
        [familiaId, personaId]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido actualizar', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Ficha como deportista de un equipo a una persona que hoy es tutora pero no
 * deportista (issue #304, sentido inverso de vincular una persona existente) —
 * añade el rol `deportista` (si no lo tenía ya) y da de alta en `equipo_deportistas`
 * en la misma transacción, con el mismo `darDeAltaEnEquipo()` que
 * `añadirDeportistaAEquipo` de la ficha de equipo (un solo equipo por
 * temporada, feature #638).
 */
export async function ficharComoDeportista(personaId: string, equipoId: string): Promise<ResultadoFamilia> {
  const resultado = await accionConPermiso<ResultadoFamilia>(
    'gestionarPersonas',
    async (client) => {
      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        `insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())
         on conflict (persona_id, rol, club_id) do nothing`,
        [personaId]
      )
      // Feature #638: rechaza un segundo equipo en la misma temporada.
      await darDeAltaEnEquipo(client, personaId, equipoId, null, [])
      return { ok: true }
    },
    opcionesAccion('No se ha podido fichar', { errorSinPermiso: ERROR_NO_ADMIN, duplicado: 'Ya está de alta en ese equipo.' })
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function actualizarObservacionesFamilia(familiaId: string, observaciones: string): Promise<ResultadoFamilia> {
  const resultado = await accionConPermiso<ResultadoFamilia>(
    'gestionarPersonas',
    async (client) => {
      await client.query('update familias set observaciones = $1 where id = $2', [observaciones.trim() || null, familiaId])
      return { ok: true }
    },
    opcionesAccion('No se ha podido guardar', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}
