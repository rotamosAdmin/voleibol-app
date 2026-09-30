import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerResultados, type ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import { obtenerMisEquiposEntrenador, type EquipoConDetalleEntrenador } from './obtenerMisEquiposEntrenador'
import { obtenerEventosHoyEntrenador, type EventosHoyEntrenador } from './obtenerEventosHoyEntrenador'
import { obtenerResumenAsistenciaEntrenador, type ResumenAsistenciaEntrenador } from './obtenerResumenAsistenciaEntrenador'
import {
  obtenerCalendarioPartidosDeportista,
  type PartidoCalendarioDeportista,
} from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

export type DashboardEntrenador = {
  equipos: EquipoConDetalleEntrenador[]
  eventosHoy: EventosHoyEntrenador
  resumenAsistencia: ResumenAsistenciaEntrenador
  clasificaciones: ClasificacionDeEquipo[]
  /** Issue #531: pestaña "Resultados" del detalle de `ClasificacionEntrenador` (`DetalleClasificacionModal`). */
  resultados: ResultadosDeEquipo[]
  /**
   * Issue #532 (`ProximosPartidosEntrenador`): calendario completo (pasados y
   * futuros) de todos los equipos del entrenador — la tarjeta decide qué
   * mostrar y "Ver todas" necesita la temporada entera, así que reutiliza
   * `obtenerCalendarioPartidosDeportista` (sustituye a la consulta propia
   * de la #508, que solo traía los 2 próximos sin los campos del detalle).
   * `respuestaActual` siempre sale `null`: el entrenador no tiene fila en
   * `asistencias_evento` como deportista.
   */
  proximosPartidos: PartidoCalendarioDeportista[]
}

/**
 * Punto de entrada único del dashboard del entrenador (issue #508,
 * `getCoachDashboard`, épica #506) — mismo patrón que
 * `obtenerDashboardDeportista`: resuelve primero los equipos (para obtener
 * `equipoIds`) y lanza el resto en paralelo (`Promise.all`), ya que ninguno
 * depende del resultado de otro.
 *
 * Sin JSX (mismo criterio que `obtenerDashboardDeportista`): el renderizado
 * pertenece a las features de interfaz de la propia épica (#525-#535).
 * El comunicado del entrenador (`getCoachMessage`/`saveCoachMessage`, issue
 * #507: `obtenerMensajeVigenteEquipo`/`guardarMensajeEquipo`) queda fuera de
 * este bundle porque es por-equipo y depende del selector de "Equipos
 * destinatarios" de la propia pantalla, no de la carga inicial — igual que
 * "Mi equipo"/"Mi semana" quedan fuera de `obtenerDashboardDeportista`.
 */
export async function obtenerDashboardEntrenador(usuarioId: string): Promise<DashboardEntrenador> {
  const equipos = await obtenerMisEquiposEntrenador(usuarioId)
  const equipoIds = equipos.map((e) => e.id)

  const [eventosHoy, resumenAsistencia, clasificaciones, resultados, proximosPartidos] = await Promise.all([
    obtenerEventosHoyEntrenador(usuarioId),
    obtenerResumenAsistenciaEntrenador(equipoIds, usuarioId),
    obtenerClasificaciones(equipoIds, usuarioId),
    obtenerResultados(equipoIds, usuarioId),
    obtenerCalendarioPartidosDeportista(equipoIds, usuarioId),
  ])

  return { equipos, eventosHoy, resumenAsistencia, clasificaciones, resultados, proximosPartidos }
}
