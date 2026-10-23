import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { horaEnZona } from '@/lib/formatoFecha'
import { aMinutos, minutosAHora } from '@/lib/minutosHorario'
import type { CanchaCuadrante, FilaPuntualCuadrante } from './tiposSemanaCuadrante'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/*
 * Techdebt #697: tipos de los partidos y de las entradas que monta la
 * pantalla. `fecha_hora` llega como texto (`lib/db/pool.ts` no convierte
 * timestamptz).
 */

export type PartidoCuadranteEntrenador = {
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
  equipos: { nombre: string; tipo_liga: string | null; categoria: string | null }
  canchas: CanchaCuadrante
}

export type EntradaPuntual = {
  id: string
  sesionId: string
  estadoSesion: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  duracionMinutosEmail: number
  fechaHoraISO: string
  tipo: 'puntual'
  cancelada: boolean
  motivoCancelacion: string | null
  huecoLibre: boolean | undefined
  equipo: {
    nombre: string
    tipo_liga: string | null
    categoria: string | null
    entrenador_principal_id: string | null
    entrenador_secundario_id: string | null
  }
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: CanchaCuadrante
}

export type EntradaPartido = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'partido'
  equipo: PartidoCuadranteEntrenador['equipos']
  rival: string
  esLocal: boolean
  lugar: string | null
  estado: string
  entrenadorId: string | null
  entrenadorNombre: string | null
  cancha: CanchaCuadrante
}

type Contexto = {
  zona: string
  nombrePorEntrenadorId: Map<string, string>
}

/** Entrenamientos puntuales agrupados por día (YYYY-MM-DD) en la zona del club. */
export function agruparPuntualesPorFecha(
  puntuales: FilaPuntualCuadrante[],
  { zona, nombrePorEntrenadorId, huecoLibrePorSesion }: Contexto & { huecoLibrePorSesion: Map<string, boolean> }
): Map<string, EntradaPuntual[]> {
  const puntualesPorFecha = new Map<string, EntradaPuntual[]>()
  for (const s of puntuales) {
    // Día en la zona del club, no slice(0, 10) en UTC: un puntual de madrugada
    // caería en el día anterior (issue #700, mismo hallazgo que la #454).
    const fecha = fechaHoyEnZonaClub(zona, new Date(s.fecha_hora)).fechaISO
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const cancelada = s.estado === 'cancelada'
    const equipoParaRol = {
      entrenador_principal_id: s.equipo_entrenador_principal_id ?? null,
      entrenador_secundario_id: s.equipo_entrenador_secundario_id ?? null,
    }
    const entrenadorId = s.entrenador_real_id ?? null
    const inicio = horaEnZona(s.fecha_hora, zona)
    const duracionMin = s.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      sesionId: s.id,
      estadoSesion: s.estado,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      duracionMinutosEmail: duracionMin,
      fechaHoraISO: s.fecha_hora,
      tipo: 'puntual',
      cancelada,
      motivoCancelacion: s.motivo_cancelacion,
      huecoLibre: cancelada ? huecoLibrePorSesion.get(s.id) : undefined,
      equipo: {
        nombre: s.equipo_nombre,
        tipo_liga: s.equipo_tipo_liga,
        categoria: s.equipo_categoria,
        ...equipoParaRol,
      },
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
      cancha: { id: s.cancha_id, nombre: s.cancha_nombre, pabellones: { id: s.pabellon_id, nombre: s.pabellon_nombre } },
    })
  }
  return puntualesPorFecha
}

/**
 * Partidos agrupados por fecha (YYYY-MM-DD) — issue #348. La duración es
 * siempre una estimación (ver lib/duracionPartido.ts): un partido no
 * guarda `eventos.duracion_minutos`.
 */
export function agruparPartidosPorFecha(
  partidos: PartidoCuadranteEntrenador[],
  { zona, nombrePorEntrenadorId }: Contexto
): Map<string, EntradaPartido[]> {
  const partidosPorFecha = new Map<string, EntradaPartido[]>()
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
