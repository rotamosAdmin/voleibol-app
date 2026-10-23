'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { errorTemporadaCerrada, errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

export type ResultadoEquipos = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

export async function crearEquipo(
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string,
  temporadaId: string
): Promise<ResultadoEquipos> {
  const resultado = await accionConPermiso<ResultadoEquipos>(
    'gestionarDeportivo',
    async (client) => {
      // Issue #362: el alta ahora vive dentro de la ficha de una temporada
      // concreta — temporadaId explícito, ya no el DEFAULT de la columna
      // (temporada_activa_id(), issue #249), que insertaría en la temporada
      // equivocada si se administra una temporada que no es la activa.
      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        'insert into equipos (nombre, tipo_liga, categoria, genero, club_id, temporada_id) values ($1, $2, $3, $4, club_unico_id(), $5)',
        [nombre.trim(), tipoLiga, categoria, genero, temporadaId]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido crear el equipo', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'Ya existe un equipo con ese nombre. Elige uno distinto.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function actualizarEquipo(
  id: string,
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string
): Promise<ResultadoEquipos> {
  const resultado = await accionConPermiso<ResultadoEquipos>(
    'gestionarDeportivo',
    async (client) => {
      const errorTemporada = await errorTemporadaCerrada(client, id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        'update equipos set nombre = $1, tipo_liga = $2, categoria = $3, genero = $4 where id = $5',
        [nombre.trim(), tipoLiga, categoria, genero, id]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido guardar', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'Ya existe otro equipo con ese nombre. Elige uno distinto.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function borrarEquipo(id: string, nombre: string): Promise<ResultadoEquipos> {
  const resultado = await accionConPermiso<ResultadoEquipos>(
    'gestionarDeportivo',
    async (client) => {
      const errorTemporada = await errorTemporadaCerrada(client, id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query('delete from equipos where id = $1', [id])
      return { ok: true }
    },
    opcionesAccion('No se ha podido borrar el equipo', {
      errorSinPermiso: ERROR_NO_ADMIN,
      traducirError: (error) => mensajeErrorBorrado(error as { code?: string; message: string }, nombre),
    })
  )
  if (resultado.ok) refresh()
  return resultado
}
