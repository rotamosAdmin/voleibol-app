'use server'

import { refresh, revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { fijarSorteo } from '@/lib/ligas/clasificacionDb'
import type { PartidoPropuesto } from '@/lib/ligas/generadorJornada'
import { validarDatosJornada, type DatosJornada } from '@/lib/ligas/jornadasLiga'
import { confirmarJornada, eliminarJornada, eliminarPartidoLiga, proponerJornada, type AvisoConflicto } from '@/lib/ligas/jornadasLigaDb'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { ERROR_GENERICO, RE_UUID, type ResultadoEdicionLiga, autorizar, escribirEnEdicion } from './ligasComun'

export type EntradaJornadaLiga = {
  ligaPabellonId: string
  equipoIds: string[]
  fecha: string
  horaInicio: string
  duracionMin: number
  partidosPorEquipo: number
}

type JornadaValidada = { ligaPabellonId: string; equipoIds: string[]; datos: DatosJornada }

/** Forma y valores de lo que llega del cliente (nunca se fía de él). */
function validarEntradaJornada(entrada: unknown): { ok: true; jornada: JornadaValidada } | { ok: false; error: string } {
  const e = (entrada ?? {}) as Partial<Record<keyof EntradaJornadaLiga, unknown>>
  const datos = validarDatosJornada({
    fecha: e.fecha,
    horaInicio: e.horaInicio,
    duracionMin: e.duracionMin,
    partidosPorEquipo: e.partidosPorEquipo,
  })
  if (!datos.ok) return datos
  if (typeof e.ligaPabellonId !== 'string' || !RE_UUID.test(e.ligaPabellonId)) return { ok: false, error: 'Elige un pabellón de la liga.' }
  if (!Array.isArray(e.equipoIds) || !e.equipoIds.every((id) => typeof id === 'string' && RE_UUID.test(id))) {
    return { ok: false, error: 'Elige los equipos de la jornada.' }
  }
  return { ok: true, jornada: { ligaPabellonId: e.ligaPabellonId, equipoIds: e.equipoIds as string[], datos: datos.datos } }
}

function esPartidoPropuesto(valor: unknown): valor is PartidoPropuesto {
  const p = valor as Partial<PartidoPropuesto> | null
  return (
    !!p &&
    typeof p.localId === 'string' &&
    RE_UUID.test(p.localId) &&
    typeof p.visitanteId === 'string' &&
    RE_UUID.test(p.visitanteId) &&
    Number.isInteger(p.franja) &&
    (p.cancha === 1 || p.cancha === 2)
  )
}

export type ResultadoProponerJornada =
  | { ok: true; partidos: PartidoPropuesto[]; faltan: { equipoId: string; faltan: number }[]; semilla: number }
  | { ok: false; error: string }

/** Propuesta de enfrentamientos, sin guardar nada. Otra propuesta = otra semilla (si no se indica, una al azar). */
export async function proponerJornadaLiga(edicionId: string, entrada: unknown, semilla?: number): Promise<ResultadoProponerJornada> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validada = validarEntradaJornada(entrada)
  if (!validada.ok) return validada
  const usada = Number.isInteger(semilla) ? (semilla as number) : Math.floor(Math.random() * 2 ** 31)
  try {
    const resultado = await conTransaccion(
      (client) =>
        proponerJornada(client, edicionId, {
          ligaPabellonId: validada.jornada.ligaPabellonId,
          equipoIds: validada.jornada.equipoIds,
          partidosPorEquipo: validada.jornada.datos.partidosPorEquipo,
          semilla: usada,
        }),
      autorizacion.usuarioId
    )
    if (!resultado.ok) return { ok: false, error: resultado.error }
    return { ok: true, partidos: resultado.partidos, faltan: resultado.faltan, semilla: usada }
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
}

export type ResultadoConfirmarJornada =
  | { ok: true; avisos: AvisoConflicto[] }
  | { ok: false; error: string; errores?: string[] }

/** Guarda la jornada propuesta (con los cambios hechos a mano), validada de nuevo en el servidor. */
export async function confirmarJornadaLiga(edicionId: string, entrada: unknown, partidos: unknown): Promise<ResultadoConfirmarJornada> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validada = validarEntradaJornada(entrada)
  if (!validada.ok) return validada
  if (!Array.isArray(partidos) || !partidos.every(esPartidoPropuesto)) return { ok: false, error: 'Los partidos de la jornada no son válidos.' }
  try {
    const resultado = await conTransaccion(async (client) => {
      const guardada = await confirmarJornada(client, edicionId, { ...validada.jornada, partidos: partidos as PartidoPropuesto[] })
      if (!guardada.ok) return { guardada, conflictos: null }
      return { guardada, conflictos: await conflictosPartidoDeEstaTransaccion(client) }
    }, autorizacion.usuarioId)
    if (!resultado.guardada.ok) return resultado.guardada
    notificarConflictosPartido(resultado.conflictos)
    revalidatePath(`/admin/ligas`, 'layout')
    revalidatePath('/admin/cuadrante')
    revalidatePath('/admin/partidos')
    refresh()
    return { ok: true, avisos: resultado.guardada.avisos }
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
}

export async function eliminarJornadaLiga(jornadaId: string): Promise<ResultadoEdicionLiga> {
  const resultado = await escribirEnEdicion([jornadaId], (client) => eliminarJornada(client, jornadaId))
  if (resultado.ok) {
    revalidatePath('/admin/cuadrante')
    revalidatePath('/admin/partidos')
  }
  return resultado
}

/**
 * Fija a mano el orden de los equipos que siguen empatados en la
 * clasificación (de primero a último). Se aplica mientras persista ese mismo
 * empate; el servidor comprueba que sigue siéndolo.
 */
export async function fijarSorteoLiga(edicionId: string, orden: unknown): Promise<ResultadoEdicionLiga> {
  if (!Array.isArray(orden) || !orden.every((id) => typeof id === 'string')) return { ok: false, error: 'El orden del sorteo no es válido.' }
  return escribirEnEdicion([edicionId, ...(orden as string[])], (client) => fijarSorteo(client, edicionId, orden))
}

/** Borra un partido pendiente de una jornada. */
export async function eliminarPartidoDeLiga(partidoId: string): Promise<ResultadoEdicionLiga> {
  const resultado = await escribirEnEdicion([partidoId], (client) => eliminarPartidoLiga(client, partidoId))
  if (resultado.ok) revalidatePath('/admin/partidos')
  return resultado
}
