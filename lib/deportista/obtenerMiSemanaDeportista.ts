import { conTransaccion } from '@/lib/db/conTransaccion'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import {
  obtenerEventosSemanaEquipos,
  type EntrenamientoSemana,
  type PartidoSemana,
} from '@/lib/calendario/obtenerEventosSemanaEquipos'
import type { ProximoEntrenamientoDeportista } from './obtenerProximoEntrenamientoDeportista'
import type { ProximoPartidoDeportista } from './obtenerProximoPartidoDeportista'
import { sqlEstadoConvocatoria, type EstadoConvocatoria } from './convocatoria'

export { lunesDeLaSemana }

export type EstadoDiaMiSemana = 'ninguno' | 'activo' | 'cancelado'

export type DiaMiSemana = {
  fecha: string
  esHoy: boolean
  entrenamientoEstado: EstadoDiaMiSemana
  partidoEstado: EstadoDiaMiSemana
  /** El entrenamiento a abrir si se pulsa la mitad de entrenamiento del día — el más próximo entre los activos, o el cancelado si todos lo están. `null` si `entrenamientoEstado` es 'ninguno'. */
  entrenamientoDetalle: ProximoEntrenamientoDeportista | null
  /** Mismo criterio que `entrenamientoDetalle`, para la mitad de partido. */
  partidoDetalle: ProximoPartidoDeportista | null
}

type CandidatoEntrenamiento = EntrenamientoSemana
type CandidatoPartido = PartidoSemana

/**
 * Datos de "Mi semana" (issue #439, épica #430) — resumen de 7 días
 * (lunes-domingo) con entrenamientos y partidos de cualquiera de los
 * equipos del deportista, para la tarjeta compacta `MiSemanaCard` (no
 * sustituye a `/deportista/calendario`, que sigue siendo el detalle
 * completo). Parametrizada por semana (`inicioSemana`, navegable con
 * `<`/`>`), así que no forma parte del bundle de `obtenerDashboardDeportista`
 * — mismo criterio ya fijado ahí para `/deportista/calendario`.
 *
 * Las consultas viven en `obtenerEventosSemanaEquipos` (extraídas en la
 * issue #533 para compartirlas con "Mi semana" de Entrenador). A diferencia
 * de `obtenerProximoEntrenamientoDeportista`/`obtenerProximoPartidoDeportista`,
 * aquí no se descartan ni los eventos pasados ni los cancelados: la semana
 * completa (incluida la parte ya transcurrida) y su estado real es
 * justamente lo que se muestra.
 *
 * Un día con entrenamiento Y partido a la vez (decisión explícita del
 * usuario, caso no cubierto por el mockup `docs/mockups/components/miSemana.png`)
 * no elige uno: `MiSemanaCard` divide la franja de estado del día en dos
 * mitades independientes, una por tipo.
 *
 * Feature #580: `personaDeportistaId`, mismo criterio que en
 * `obtenerProximoEntrenamientoDeportista`.
 */
export async function obtenerMiSemanaDeportista(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId: string,
  personaDeportistaId?: string
): Promise<{ dias: DiaMiSemana[] }> {
  const { diasDeLaSemana, hoy, entrenamientosPorFecha, partidosPorFecha } = await obtenerEventosSemanaEquipos(
    equipoIds,
    inicioSemana,
    usuarioId,
    { personaDeportistaId }
  )

  const eventoIdsEntrenamiento = [...entrenamientosPorFecha.values()].flat().map((c) => c.eventoId).filter(Boolean) as string[]
  const eventoIdsPartido = [...partidosPorFecha.values()].flat().map((c) => c.eventoId)
  const [respuestasPorEvento, convocatoriaPorPartido] = await Promise.all([
    obtenerRespuestasPorEvento([...eventoIdsEntrenamiento, ...eventoIdsPartido], usuarioId, personaDeportistaId),
    obtenerConvocatoriaPorPartido(
      [...partidosPorFecha.values()].flat().map((c) => c.id),
      usuarioId,
      personaDeportistaId
    ),
  ])

  const porHoraInicio = (a: { horaInicio: string }, b: { horaInicio: string }) => a.horaInicio.localeCompare(b.horaInicio)

  const dias: DiaMiSemana[] = diasDeLaSemana.map((fecha) => {
    const entrenamientos = entrenamientosPorFecha.get(fecha) ?? []
    const entrenamientosActivos = entrenamientos.filter((c) => !c.cancelado).sort(porHoraInicio)
    const entrenamientoElegido = entrenamientosActivos[0] ?? [...entrenamientos].sort(porHoraInicio)[0] ?? null
    const entrenamientoEstado: EstadoDiaMiSemana =
      entrenamientosActivos.length > 0 ? 'activo' : entrenamientos.length > 0 ? 'cancelado' : 'ninguno'

    const partidos = partidosPorFecha.get(fecha) ?? []
    const partidosActivos = partidos.filter((c) => !c.cancelado).sort(porHoraInicio2)
    const partidoElegido = partidosActivos[0] ?? [...partidos].sort(porHoraInicio2)[0] ?? null
    const partidoEstado: EstadoDiaMiSemana = partidosActivos.length > 0 ? 'activo' : partidos.length > 0 ? 'cancelado' : 'ninguno'

    return {
      fecha,
      esHoy: fecha === hoy,
      entrenamientoEstado,
      partidoEstado,
      entrenamientoDetalle: entrenamientoElegido
        ? { ...quitarCancelado(entrenamientoElegido), respuestaActual: respuestasPorEvento.get(entrenamientoElegido.eventoId ?? '') ?? null }
        : null,
      partidoDetalle: partidoElegido
        ? {
            ...quitarCanceladoPartido(partidoElegido),
            respuestaActual: respuestasPorEvento.get(partidoElegido.eventoId) ?? null,
            convocatoria: convocatoriaPorPartido.get(partidoElegido.id) ?? null,
          }
        : null,
    }
  })

  return { dias }
}

function porHoraInicio2(a: { fechaHora: string }, b: { fechaHora: string }): number {
  return new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime()
}

function quitarCancelado(c: CandidatoEntrenamiento): ProximoEntrenamientoDeportista {
  const { cancelado, ...resto } = c
  return resto
}

function quitarCanceladoPartido(c: CandidatoPartido): ProximoPartidoDeportista {
  const { cancelado, ...resto } = c
  return resto
}

export async function obtenerRespuestasPorEvento(
  eventoIds: string[],
  usuarioId: string,
  personaDeportistaId?: string
): Promise<Map<string, { estado: 'confirmado' | 'rechazado'; motivo: string | null }>> {
  const idsUnicos = [...new Set(eventoIds)]
  if (idsUnicos.length === 0 || !usuarioId) return new Map()

  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ evento_id: string; estado: 'confirmado' | 'rechazado'; motivo: string | null }>(
      `select evento_id, estado, motivo
         from asistencias_evento
        where evento_id = any($1::uuid[]) and deportista_id = coalesce($3::uuid, (select persona_id from usuarios where id = $2))
          and estado <> 'pendiente'`,
      [idsUnicos, usuarioId, personaDeportistaId ?? null]
    )
    return new Map(rows.map((r) => [r.evento_id, { estado: r.estado, motivo: r.motivo }]))
  }, usuarioId)
}

/** Feature #546: situación de convocatoria de quien mira en cada partido de la semana (ver `lib/deportista/convocatoria.ts`). */
export async function obtenerConvocatoriaPorPartido(
  partidoIds: string[],
  usuarioId: string,
  personaDeportistaId?: string
): Promise<Map<string, EstadoConvocatoria | null>> {
  const idsUnicos = [...new Set(partidoIds)]
  if (idsUnicos.length === 0 || !usuarioId) return new Map()

  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string; convocatoria: EstadoConvocatoria | null }>(
      `select p.id, ${sqlEstadoConvocatoria('coalesce($3::uuid, (select persona_id from usuarios where id = $2))')} as convocatoria
         from partidos p
         join eventos e on e.id = p.evento_id
        where p.id = any($1::uuid[])`,
      [idsUnicos, usuarioId, personaDeportistaId ?? null]
    )
    return new Map(rows.map((r) => [r.id, r.convocatoria]))
  }, usuarioId)
}
