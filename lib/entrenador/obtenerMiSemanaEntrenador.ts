import { obtenerEventosSemanaEquipos } from '@/lib/calendario/obtenerEventosSemanaEquipos'
import { horaEnZona } from '@/lib/formatoFecha'

export type EventoMiSemanaEntrenador = {
  tipo: 'entrenamiento' | 'partido'
  /** `null` en un entrenamiento recurrente todavía sin materializar. */
  eventoId: string | null
  horaInicio: string
  equipoNombre: string
  /** Solo en partidos. */
  rival: string | null
  cancelado: boolean
}

export type DiaMiSemanaEntrenador = {
  fecha: string
  esHoy: boolean
  /** Entrenamientos y partidos del día, por hora de inicio (los cancelados incluidos). */
  eventos: EventoMiSemanaEntrenador[]
}

export type MiSemanaEntrenador = {
  /** Lunes de la semana (YYYY-MM-DD) — lo que necesitan `‹`/`›` y "Ver calendario completo". */
  inicioSemana: string
  dias: DiaMiSemanaEntrenador[]
}

/**
 * Datos de "Mi semana" del nuevo dashboard de Entrenador (issue #533, épica
 * #506): entrenamientos y partidos de lunes a domingo de todos los equipos
 * del entrenador (`equipoIds`, los de `obtenerMisEquiposEntrenador`), con
 * las mismas consultas que "Mi semana" de Deportista
 * (`obtenerEventosSemanaEquipos`). A diferencia de Deportista, no elige un
 * evento por tipo: el bloque cuenta los eventos del día y su detalle los
 * lista todos. Los cancelados se devuelven marcados (`cancelado`) — no
 * cuentan en "N eventos" pero sí aparecen en el detalle (decisión explícita
 * del usuario).
 */
export async function obtenerMiSemanaEntrenador(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId: string
): Promise<MiSemanaEntrenador> {
  const { diasDeLaSemana, hoy, entrenamientosPorFecha, partidosPorFecha, zona } = await obtenerEventosSemanaEquipos(
    equipoIds,
    inicioSemana,
    usuarioId
  )

  const dias = diasDeLaSemana.map((fecha) => {
    const entrenamientos: EventoMiSemanaEntrenador[] = (entrenamientosPorFecha.get(fecha) ?? []).map((e) => ({
      tipo: 'entrenamiento',
      eventoId: e.eventoId ?? null,
      horaInicio: e.horaInicio,
      equipoNombre: e.equipoNombre,
      rival: null,
      cancelado: e.cancelado,
    }))
    const partidos: EventoMiSemanaEntrenador[] = (partidosPorFecha.get(fecha) ?? []).map((p) => ({
      tipo: 'partido',
      eventoId: p.eventoId,
      horaInicio: horaEnZona(p.fechaHora, zona),
      equipoNombre: p.equipoNombre,
      rival: p.rival,
      cancelado: p.cancelado,
    }))

    return {
      fecha,
      esHoy: fecha === hoy,
      eventos: [...entrenamientos, ...partidos].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
    }
  })

  return { inicioSemana, dias }
}
