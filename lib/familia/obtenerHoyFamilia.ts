import { obtenerEventosSemanaEquipos } from '@/lib/calendario/obtenerEventosSemanaEquipos'
import {
  lunesDeLaSemana,
  obtenerConvocatoriaPorPartido,
  obtenerRespuestasPorEvento,
} from '@/lib/deportista/obtenerMiSemanaDeportista'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { obtenerZonaClub } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { horaEnZona } from '@/lib/formatoFecha'

/**
 * Deportista de la familia cuya actividad se reúne en la vista Familia
 * (feature #1072): un hijo, o la propia persona tutora si además es
 * deportista. `deportistaId` es la persona por la que se responde la
 * asistencia (`/api/deportistas/asistencia`); sin él responde la propia
 * persona usuaria.
 */
export type MiembroFamilia = {
  personaId: string
  nombre: string
  equipoIds: string[]
  deportistaId?: string
}

type BaseActividadHoy = {
  /** Única entre todos los miembros: un mismo evento puede ser de dos hermanos. */
  clave: string
  /** «HH:MM» en la zona del club, para ordenar y mostrar. */
  hora: string
  cancelado: boolean
  deportistaNombre: string
  deportistaId?: string
}

export type ActividadHoyFamilia = BaseActividadHoy &
  (
    | { tipo: 'entrenamiento'; entrenamiento: ProximoEntrenamientoDeportista }
    | { tipo: 'partido'; partido: ProximoPartidoDeportista }
  )

/**
 * Entrenamientos y partidos de hoy de todos los miembros de la familia
 * (feature #1072), activos y cancelados, ordenados por hora. Sale de la misma
 * lectura que «Su semana» (`obtenerEventosSemanaEquipos`, con las
 * convocatorias puntuales de partido), quedándose con el día de hoy; a
 * diferencia de «Su semana», que elige uno por tipo y día, aquí van todos.
 * Cada actividad lleva la respuesta de asistencia y la convocatoria de su
 * deportista, para abrir el mismo modal de detalle que las tarjetas.
 */
export async function obtenerHoyFamilia(miembros: MiembroFamilia[], usuarioId: string): Promise<ActividadHoyFamilia[]> {
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = lunesDeLaSemana(hoy)

  const porMiembro = await Promise.all(
    miembros
      .filter((m) => m.equipoIds.length > 0)
      .map((miembro) => actividadesDeHoy(miembro, hoy, inicioSemana, zona, usuarioId))
  )

  return porMiembro
    .flat()
    .sort((a, b) => a.hora.localeCompare(b.hora) || a.deportistaNombre.localeCompare(b.deportistaNombre))
}

async function actividadesDeHoy(
  miembro: MiembroFamilia,
  hoy: string,
  inicioSemana: string,
  zona: string,
  usuarioId: string
): Promise<ActividadHoyFamilia[]> {
  const { entrenamientosPorFecha, partidosPorFecha } = await obtenerEventosSemanaEquipos(
    miembro.equipoIds,
    inicioSemana,
    usuarioId,
    { personaDeportistaId: miembro.deportistaId }
  )
  const entrenamientos = entrenamientosPorFecha.get(hoy) ?? []
  const partidos = partidosPorFecha.get(hoy) ?? []

  const [respuestas, convocatorias] = await Promise.all([
    obtenerRespuestasPorEvento(
      [...entrenamientos.map((e) => e.eventoId).filter(Boolean), ...partidos.map((p) => p.eventoId)] as string[],
      usuarioId,
      miembro.deportistaId
    ),
    obtenerConvocatoriaPorPartido(
      partidos.map((p) => p.id),
      usuarioId,
      miembro.deportistaId
    ),
  ])

  const base = { deportistaNombre: miembro.nombre, deportistaId: miembro.deportistaId }

  return [
    ...entrenamientos.map(({ cancelado, ...entrenamiento }): ActividadHoyFamilia => ({
      ...base,
      tipo: 'entrenamiento',
      clave: `entrenamiento-${entrenamiento.eventoId ?? `${entrenamiento.horarioPlanificadoId}-${entrenamiento.fecha}`}-${miembro.personaId}`,
      hora: entrenamiento.horaInicio,
      cancelado,
      entrenamiento: { ...entrenamiento, respuestaActual: respuestas.get(entrenamiento.eventoId ?? '') ?? null },
    })),
    ...partidos.map(({ cancelado, ...partido }): ActividadHoyFamilia => ({
      ...base,
      tipo: 'partido',
      clave: `partido-${partido.id}-${miembro.personaId}`,
      hora: horaEnZona(partido.fechaHora, zona),
      cancelado,
      partido: {
        ...partido,
        respuestaActual: respuestas.get(partido.eventoId) ?? null,
        convocatoria: convocatorias.get(partido.id) ?? null,
      },
    })),
  ]
}
