import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { horaEnZona } from '@/lib/formatoFecha'
import { aMinutos, minutosAHora } from '@/lib/minutosHorario'
import type { CanchaCuadrante, HorarioSemana } from './tiposSemanaCuadrante'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/*
 * Techdebt #697: tipos de los datos y de las entradas que monta el Cuadrante
 * de Admin. `fecha_hora` llega como texto (`lib/db/pool.ts` no convierte
 * timestamptz).
 */

export type PuntualCuadranteAdmin = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_perdidos: number
  estado: string
  motivo_cancelacion: string | null
  entrenador_real_id: string | null
  equipos: HorarioSemana['equipos']
  canchas: CanchaCuadrante
  incidencias: { id: string; estado: string }[]
}

export type PartidoCuadranteAdmin = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  entrenador_id: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipos: { id: string; nombre: string; tipo_liga: string | null; categoria: string | null }
  canchas: CanchaCuadrante
}

export type EntradaPuntualAdmin = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'puntual'
  equipo: PuntualCuadranteAdmin['equipos']
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: CanchaCuadrante
  balonesPerdidos: number
  incidenciasAbiertas: number
  cancelada: boolean
  motivoCancelacion: string | null
}

export type EntradaPartidoAdmin = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'partido'
  equipo: PartidoCuadranteAdmin['equipos']
  rival: string
  esLocal: boolean
  lugar: string | null
  estado: string
  entrenadorId: string | null
  entrenadorNombre: string | null
  cancha: CanchaCuadrante
}

type Contexto = { zona: string; nombrePorEntrenadorId: Map<string, string> }

/** Entradas puntuales agrupadas por fecha (YYYY-MM-DD). */
export function agruparPuntualesAdminPorFecha(puntuales: PuntualCuadranteAdmin[], { zona, nombrePorEntrenadorId }: Contexto): Map<string, EntradaPuntualAdmin[]> {
  const puntualesPorFecha = new Map<string, EntradaPuntualAdmin[]>()
  for (const s of puntuales) {
    // Día en la zona del club, no slice(0, 10) en UTC: un puntual de madrugada
    // caería en el día anterior (issue #700, mismo hallazgo que la #454).
    const fecha = fechaHoyEnZonaClub(zona, new Date(s.fecha_hora)).fechaISO
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const incidenciasAbiertas = (s.incidencias ?? []).filter((i) => i.estado === 'abierta').length
    const entrenadorId = s.entrenador_real_id ?? null
    const inicio = horaEnZona(s.fecha_hora, zona)
    const duracionMin = s.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'puntual',
      equipo: s.equipos,
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, {
        entrenador_principal_id: s.equipos?.entrenador_principal_id ?? null,
        entrenador_secundario_id: s.equipos?.entrenador_secundario_id ?? null,
      }),
      cancha: s.canchas,
      balonesPerdidos: s.balones_perdidos ?? 0,
      incidenciasAbiertas,
      cancelada: s.estado === 'cancelada',
      motivoCancelacion: s.motivo_cancelacion,
    })
  }
  return puntualesPorFecha
}

/**
 * Partidos agrupados por fecha (YYYY-MM-DD) — issue #348. La duración es
 * siempre una estimación (ver lib/duracionPartido.ts): un partido no
 * guarda `eventos.duracion_minutos`.
 */
export function agruparPartidosAdminPorFecha(partidos: PartidoCuadranteAdmin[], { zona, nombrePorEntrenadorId }: Contexto): Map<string, EntradaPartidoAdmin[]> {
  const partidosPorFecha = new Map<string, EntradaPartidoAdmin[]>()
  for (const p of partidos) {
    // Mismo motivo que los puntuales (issue #700).
    const fecha = fechaHoyEnZonaClub(zona, new Date(p.fecha_hora)).fechaISO
    if (!partidosPorFecha.has(fecha)) partidosPorFecha.set(fecha, [])
    const entrenadorId = p.entrenador_id ?? null
    const inicio = horaEnZona(p.fecha_hora, zona)
    const duracionMin = p.duracion_minutos ?? DURACION_PARTIDO_MINUTOS_POR_DEFECTO
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    partidosPorFecha.get(fecha)!.push({
      id: p.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'partido',
      equipo: p.equipos,
      rival: p.rival,
      esLocal: p.es_local,
      lugar: p.lugar,
      estado: p.estado,
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      cancha: p.canchas,
    })
  }
  return partidosPorFecha
}
