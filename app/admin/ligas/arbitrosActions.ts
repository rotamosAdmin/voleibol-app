'use server'

import { refresh, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { accionConPermiso } from '@/lib/actions/accion'
import { esUuid } from '@/lib/validacion'
import { validarEntradaAsignacion } from '@/lib/ligas/arbitrosLiga'
import { anadirArbitroAObjetivos, guardarArbitrosDelObjetivo, quitarAsignacion } from '@/lib/ligas/arbitrosLigaDb'

/**
 * Asignaciones de árbitros (feature #875, épica #871): las gestionan quienes
 * tienen `gestionarDeportivo` (administrador y director técnico), desde la
 * edición de la liga (Jornadas) y desde la ficha del árbitro (Personas). Una
 * temporada cerrada no admite cambios; lo comprueba lib/ligas/arbitrosLigaDb.ts.
 */

export type ResultadoArbitros = { ok: true } | { ok: false; error: string }

async function conPermiso(accion: (client: PoolClient) => Promise<ResultadoArbitros>): Promise<ResultadoArbitros> {
  const resultado = await accionConPermiso('gestionarDeportivo', (client) => accion(client), {
    contexto: 'Error al asignar árbitros:',
    errorSinPermiso: 'No tienes permiso para asignar árbitros.',
  })
  if (resultado.ok) {
    revalidatePath('/admin/ligas', 'layout')
    revalidatePath('/admin/personas', 'layout')
    revalidatePath('/arbitro')
    refresh()
  }
  return resultado
}

/**
 * Deja como árbitros de una edición, una jornada o un partido exactamente a
 * `personaIds` (desde la ventana de la competición).
 */
export async function guardarArbitrosDelObjetivoLiga(nivel: string, objetivoId: string, personaIds: unknown): Promise<ResultadoArbitros> {
  const entrada = validarEntradaAsignacion(nivel, [objetivoId], personaIds)
  if (!entrada.ok) return entrada
  return conPermiso((client) => guardarArbitrosDelObjetivo(client, entrada.nivel, entrada.objetivoIds[0], entrada.personaIds))
}

/** Asigna a un árbitro varios objetivos del mismo nivel (desde su ficha). */
export async function asignarArbitroLiga(personaId: string, nivel: string, objetivoIds: unknown): Promise<ResultadoArbitros> {
  const entrada = validarEntradaAsignacion(nivel, objetivoIds, [personaId])
  if (!entrada.ok) return entrada
  return conPermiso((client) => anadirArbitroAObjetivos(client, entrada.personaIds[0], entrada.nivel, entrada.objetivoIds))
}

/** Quita una asignación (desde la ficha del árbitro). */
export async function quitarAsignacionArbitroLiga(asignacionId: string): Promise<ResultadoArbitros> {
  if (!esUuid(asignacionId)) return { ok: false, error: 'La asignación no es válida.' }
  return conPermiso((client) => quitarAsignacion(client, asignacionId))
}
