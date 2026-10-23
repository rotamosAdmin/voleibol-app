'use client'

import { useState } from 'react'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS, errorDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'
import { errorVigenciaHorario } from '@/lib/vigenciaHorario'
import { aMinutos, minutosAHora, duracionEnMinutos, seSolapanHorarios } from '@/lib/minutosHorario'
import { comprobarSolapamientoHorarios, type HorarioExistente } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions'

/**
 * Lo que comparten el alta (`FormularioHorarioEquipo`) y la edición en línea
 * (`FilaHorarioEquipo`) de un horario de equipo (techdebt #908): las horas de
 * inicio y fin enlazadas, la validación y la búsqueda de solapamientos. Las
 * decisiones (compartir, fusionar, avisar) siguen en cada componente porque
 * difieren.
 */

/**
 * Hora de inicio y de fin enlazadas: al mover el inicio, el fin se desplaza
 * conservando la duración; sin fin todavía, se propone `duracionPorDefectoMinutos`.
 */
export function useHorasHorario(horaInicial: string, horaFinInicial: string, duracionPorDefectoMinutos: number) {
  const [hora, setHora] = useState(horaInicial)
  const [horaFin, setHoraFin] = useState(horaFinInicial)

  function cambiarHoraInicio(nuevaHora: string) {
    const horaAnterior = hora
    setHora(nuevaHora)

    if (!horaFin) {
      // Sin hora fin todavía: sugerimos la duración por defecto
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + duracionPorDefectoMinutos))
    } else if (horaAnterior) {
      // Ya había una duración marcada: la mantenemos, desplazando el fin
      const duracionActual = aMinutos(horaFin) - aMinutos(horaAnterior)
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + duracionActual))
    }
  }

  return { hora, setHora, horaFin, setHoraFin, cambiarHoraInicio }
}

/** Vigencia y duración del horario; devuelve el mensaje de error o la duración en minutos. */
export function validarVigenciaYDuracion(
  hora: string,
  horaFin: string,
  vigenteDesde: string,
  vigenteHasta: string,
  finTemporada: string
): { ok: true; duracionMinutos: number } | { ok: false; error: string } {
  const errorVigencia = errorVigenciaHorario(vigenteDesde, vigenteHasta, finTemporada)
  if (errorVigencia) return { ok: false, error: errorVigencia }

  const duracionMinutos = duracionEnMinutos(hora, horaFin)
  const errorDuracion = errorDuracionEntrenamiento(duracionMinutos)
  if (errorDuracion) return { ok: false, error: errorDuracion }

  return { ok: true, duracionMinutos }
}

/** Horarios vigentes hoy que se solapan con el propuesto, por cancha o por equipo. */
export async function buscarConflictosHorario(datos: {
  canchaId: string
  diaSemana: number
  hora: string
  duracionMinutos: number
  /** Fecha de hoy (YYYY-MM-DD) en la zona del club. */
  hoy: string
  equipoId: string
  /** Al editar, el horario que se está guardando. */
  horarioIdExcluir?: string
}): Promise<{ ok: true; conflictos: HorarioExistente[] } | { ok: false; error: string }> {
  // Un horario que cruza la medianoche puede solaparse con otro del día
  // anterior o del siguiente, no solo del mismo día de la semana (bug #10).
  const resultado = await comprobarSolapamientoHorarios(datos.canchaId, datos.diaSemana, datos.horarioIdExcluir, datos.equipoId)
  if (!resultado.ok) return resultado

  const inicioNuevo = aMinutos(datos.hora)
  const finNuevo = inicioNuevo + datos.duracionMinutos

  const conflictos = (resultado.existentes ?? []).filter((h) => {
    const activo = h.vigente_desde <= datos.hoy && (!h.vigente_hasta || h.vigente_hasta >= datos.hoy)
    if (!activo) return false
    const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
    const finExistente = inicioExistente + (h.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS)
    return seSolapanHorarios(datos.diaSemana, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
  })
  return { ok: true, conflictos }
}
