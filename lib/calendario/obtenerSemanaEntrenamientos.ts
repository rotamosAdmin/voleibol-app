import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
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
} from '@/lib/calendario/construirSemanaCuadrante'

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

export type DiaSemana = {
  fecha: string
  esHoy: boolean
  esFinDeSemana: boolean
  eventos: EventoSemana[]
}

/**
 * Semana de entrenamientos (solo lectura, sin acciones) para uno o varios
 * equipos — compartido por `/deportista/calendario` (equipos propios) y
 * `/familia/calendario` (equipos de los hijos vinculados). Devuelve datos
 * puros (sin JSX, techdebt #412): el Server Component que llama monta
 * `TrainingCard`/`StatusBadge` con estos datos como props. Sin `acciones`
 * (cancelar/deshacer) ni cálculo de hueco libre: eso sigue siendo exclusivo
 * de admin/entrenador (issue #328, alcance de la fase).
 */
export async function obtenerSemanaEntrenamientos(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId?: string
): Promise<{ dias: DiaSemana[]; error: string | null }> {
  if (equipoIds.length === 0) {
    return { dias: [], error: null }
  }

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const finSemana = sumarDias(inicioSemana, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const { puntuales, horarios, ocurrenciasCanceladas, sesionesMaterializadas, nombrePorEntrenadorId } = await conTransaccion(async (client) => {
    const { rows: puntualesSinFiltrar } = await client.query(
      'select * from cuadrante_entrenamientos_puntuales($1, $2)',
      [inicioSemana, finSemana]
    )
    const puntuales = puntualesSinFiltrar.filter((p: any) => equipoIds.includes(p.equipo_id))

    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      equipoIds,
      inicioSemana,
      finSemana,
    })

    const idsEntrenadores = [
      ...(horarios ?? []).flatMap((h: any) => [
        h.equipos?.entrenador_principal_id,
        h.equipos?.entrenador_secundario_id,
        h.entrenador_habitual_id,
      ]),
      ...(sesionesMaterializadas ?? []).map((s: any) => s.entrenador_real_id),
      ...puntuales.flatMap((p: any) => [p.equipo_entrenador_principal_id, p.equipo_entrenador_secundario_id, p.entrenador_real_id]),
    ]
    const nombrePorEntrenadorId = await mapaNombresEntrenadores(client, idsEntrenadores)

    return { puntuales, horarios, ocurrenciasCanceladas, sesionesMaterializadas, nombrePorEntrenadorId }
  }, usuarioId)

  const motivoOcurrenciaPorClave = new Map(
    (ocurrenciasCanceladas ?? []).map((o: any) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo])
  )
  const sesionesPorOcurrencia = new Map(
    (sesionesMaterializadas ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s])
  )

  const puntualesPorFecha = new Map<string, any[]>()
  for (const s of puntuales) {
    // fecha_hora llega como texto en UTC (lib/db/pool.ts no parsea
    // TIMESTAMPTZ) — slice(0, 10) daría el día de calendario en UTC, no en
    // Europe/Madrid, y un puntual de madrugada quedaría bajo el día
    // anterior, fuera de diasDeLaSemana (issue #454).
    const fecha = fechaHoyEnZonaClub(new Date(s.fecha_hora)).fechaISO
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const cancelada = s.estado === 'cancelada'
    const equipoParaRol = {
      entrenador_principal_id: s.equipo_entrenador_principal_id ?? null,
      entrenador_secundario_id: s.equipo_entrenador_secundario_id ?? null,
    }
    const entrenadorId = s.entrenador_real_id ?? null
    const inicio = new Date(s.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = s.duracion_minutos ?? 90
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    const entrenadorNombre = nombrePorEntrenadorId.get(entrenadorId) ?? null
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

  const dias: DiaSemana[] = diasDeLaSemana.map((fecha) => {
    const recurrentes = entradasRecurrentesDelDia(fecha, horarios ?? [], {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId,
    }).map((e: any) => {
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

    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    return {
      fecha,
      esHoy: fecha === hoy,
      esFinDeSemana: diaSemanaNum === 0 || diaSemanaNum === 6,
      eventos: [...recurrentes, ...(puntualesPorFecha.get(fecha) ?? [])],
    }
  })

  return { dias, error: null }
}
