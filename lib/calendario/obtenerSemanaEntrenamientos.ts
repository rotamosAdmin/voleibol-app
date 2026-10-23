import { conTransaccion } from '@/lib/db/conTransaccion'
import { textoContraRival } from '@/lib/partidos/descanso'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, diaSemanaDe } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { sqlConvocadaEnPartido } from '@/lib/deportista/convocatoria'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import {
  aMinutos,
  minutosAHora,
  lunesDeLaSemana,
  obtenerHorariosYEstadoReal,
  mapaNombresEntrenadores,
  entradasRecurrentesDelDia,
  mapaSesionesPorOcurrencia,
} from '@/lib/calendario/construirSemanaCuadrante'
import { obtenerPuntualesCuadrante } from '@/lib/calendario/lecturasCuadrante'
import { horaEnZona } from '@/lib/formatoFecha'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

export { lunesDeLaSemana }

type EventoSemana = {
  id: string
  inicioMinutos: number
  finMinutos: number
  horaInicio: string
  horaRango: string
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  colorFondo: string
  colorBorde: string
  entrenadorEtiqueta: string
  esPuntual: boolean
  cancelada: boolean
  motivoCancelacion: string | null
}

/** Fila de la consulta de partidos de la semana (feature #694). */
type FilaPartidoSemana = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  estado: string
  entrenador_id: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipo_nombre: string | null
  equipo_tipo_liga: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
}

export type DiaSemana = {
  fecha: string
  esHoy: boolean
  esFinDeSemana: boolean
  eventos: EventoSemana[]
}

/**
 * Semana de entrenamientos y partidos (solo lectura, sin acciones) para uno
 * o varios equipos — compartido por `/deportista/calendario` (equipos
 * propios) y `/familia/calendario` (equipos de los hijos vinculados).
 * Devuelve datos puros (sin JSX, techdebt #412): el Server Component que
 * llama monta `TrainingCard`/`StatusBadge` con estos datos como props. Sin
 * `acciones` (cancelar/deshacer) ni cálculo de hueco libre: eso sigue
 * siendo exclusivo de admin/entrenador (issue #328, alcance de la fase).
 *
 * Feature #694: los partidos entran en la misma lista de eventos, con la
 * composición del Cuadrante (issue #348) — "Equipo vs Rival", lugar de
 * `textoLugarPartido`, entrenador del partido y duración estimada —, más
 * los de otros equipos en cuya convocatoria está alguna de
 * `personasConvocadas` (convocatoria puntual, feature #630). Un partido con
 * fecha por confirmar (feature #689) no tiene día ni hora: queda fuera.
 */
export async function obtenerSemanaEntrenamientos(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId: string,
  personasConvocadas: string[] = []
): Promise<{ dias: DiaSemana[]; error: string | null }> {
  if (equipoIds.length === 0) {
    return { dias: [], error: null }
  }

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const finSemana = sumarDias(inicioSemana, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const { puntuales, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos, nombrePorEntrenadorId } = await conTransaccion(async (client) => {
    const puntualesSinFiltrar = await obtenerPuntualesCuadrante(client, inicioSemana, finSemana)
    const puntuales = puntualesSinFiltrar.filter((p) => equipoIds.includes(p.equipo_id))

    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      equipoIds,
      inicioSemana,
      finSemana,
      zona,
    })

    const { rows: partidos } = await client.query<FilaPartidoSemana>(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.estado, coalesce(p.entrenador_real_id, p.entrenador_id) as entrenador_id,
         e.fecha_hora, e.duracion_minutos,
         eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where (e.equipo_id = any($1::uuid[]) or ${sqlConvocadaEnPartido('any($4::uuid[])')})
         and e.fecha_hora >= $2 and e.fecha_hora < $3
         and not p.fecha_por_confirmar`,
      [
        equipoIds,
        construirFechaHora(zona, inicioSemana, '00:00'),
        construirFechaHora(zona, sumarDias(finSemana, 1), '00:00'),
        personasConvocadas,
      ]
    )

    const idsEntrenadores = [
      ...horarios.flatMap((h) => [
        h.equipos?.entrenador_principal_id,
        h.equipos?.entrenador_secundario_id,
        h.entrenador_habitual_id,
      ]),
      ...sesionesMaterializadas.map((s) => s.entrenador_real_id),
      ...puntuales.flatMap((p) => [p.equipo_entrenador_principal_id, p.equipo_entrenador_secundario_id, p.entrenador_real_id]),
      ...partidos.map((p) => p.entrenador_id),
    ]
    const nombrePorEntrenadorId = await mapaNombresEntrenadores(client, idsEntrenadores)

    return { puntuales, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos, nombrePorEntrenadorId }
  }, usuarioId)

  const motivoOcurrenciaPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas, zona)

  const puntualesPorFecha = new Map<string, EventoSemana[]>()
  for (const s of puntuales) {
    // fecha_hora llega como texto en UTC (lib/db/pool.ts no parsea
    // TIMESTAMPTZ) — slice(0, 10) daría el día de calendario en UTC, no en
    // la zona del club, y un puntual de madrugada quedaría bajo el día
    // anterior, fuera de diasDeLaSemana (issue #454).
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
    const entrenadorNombre = entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null
    const entrenadorRol = rolEntrenadorEquipo(entrenadorId, equipoParaRol)
    const colorLiga = coloresTipoLiga(s.equipo_tipo_liga ?? null)
    puntualesPorFecha.get(fecha)!.push({
      id: `puntual-${s.id}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      horaInicio: inicio,
      horaRango: `${inicio}–${fin}`,
      equipoNombre: s.equipo_nombre ?? '—',
      pabellonNombre: s.pabellon_nombre ?? null,
      canchaNombre: s.cancha_nombre ?? null,
      colorFondo: colorLiga.fondo,
      colorBorde: colorLiga.borde,
      entrenadorEtiqueta: entrenadorRol + (entrenadorRol !== 'Sin asignar' ? `: ${entrenadorNombre ?? '—'}` : ''),
      esPuntual: true,
      cancelada,
      motivoCancelacion: cancelada ? etiquetaMotivoCancelacion(s.motivo_cancelacion) : null,
    })
  }

  const partidosPorFecha = new Map<string, EventoSemana[]>()
  for (const p of partidos) {
    // Mismo motivo que los puntuales (issue #454): día en la zona del club, no slice(0, 10) en UTC.
    const fecha = fechaHoyEnZonaClub(zona, new Date(p.fecha_hora)).fechaISO
    const inicio = horaEnZona(p.fecha_hora, zona)
    const duracionMin = p.duracion_minutos ?? DURACION_PARTIDO_MINUTOS_POR_DEFECTO
    const colorLiga = coloresTipoLiga(p.equipo_tipo_liga ?? null)
    partidosPorFecha.set(fecha, [
      ...(partidosPorFecha.get(fecha) ?? []),
      {
        id: `partido-${p.id}`,
        inicioMinutos: aMinutos(inicio),
        finMinutos: aMinutos(inicio) + duracionMin,
        horaInicio: inicio,
        horaRango: `${inicio}–${minutosAHora(aMinutos(inicio) + duracionMin)}`,
        equipoNombre: textoContraRival(p.equipo_nombre ?? '—', p.rival),
        pabellonNombre: textoLugarPartido({
          esLocal: p.es_local,
          pabellonNombre: p.pabellon_nombre,
          canchaNombre: p.cancha_nombre,
          lugar: p.lugar,
        }),
        canchaNombre: null,
        colorFondo: colorLiga.fondo,
        colorBorde: colorLiga.borde,
        entrenadorEtiqueta: p.entrenador_id ? `Entrenador: ${nombrePorEntrenadorId.get(p.entrenador_id) ?? '—'}` : 'Sin asignar',
        esPuntual: false,
        cancelada: p.estado === 'cancelado',
        motivoCancelacion: null,
      },
    ])
  }

  const dias: DiaSemana[] = diasDeLaSemana.map((fecha) => {
    const recurrentes = entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId,
    }).map((e): EventoSemana => {
      const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)
      return {
        id: `recurrente-${e.id}`,
        inicioMinutos: e.inicioMinutos,
        finMinutos: e.finMinutos,
        horaInicio: e.hora.split('–')[0],
        horaRango: e.hora,
        equipoNombre: e.equipo?.nombre ?? '—',
        pabellonNombre: e.cancha?.pabellones?.nombre ?? null,
        canchaNombre: e.canchaNombre ?? e.cancha?.nombre ?? null,
        colorFondo: colorLiga.fondo,
        colorBorde: colorLiga.borde,
        entrenadorEtiqueta: e.entrenadorRol + (e.entrenadorRol !== 'Sin asignar' ? `: ${e.entrenadorNombre ?? '—'}` : ''),
        esPuntual: false,
        cancelada: e.cancelada,
        motivoCancelacion: e.cancelada ? etiquetaMotivoCancelacion(e.motivoCancelacion) : null,
      }
    })

    const diaSemanaNum = diaSemanaDe(fecha)

    return {
      fecha,
      esHoy: fecha === hoy,
      esFinDeSemana: diaSemanaNum === 0 || diaSemanaNum === 6,
      eventos: [...recurrentes, ...(puntualesPorFecha.get(fecha) ?? []), ...(partidosPorFecha.get(fecha) ?? [])],
    }
  })

  return { dias, error: null }
}
