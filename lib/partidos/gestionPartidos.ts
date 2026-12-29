import type { ConflictoHorarioPartido, DatosPartido } from '@/app/admin/temporadas/partidosActions'
import type { ResultadoTemporadas } from '@/app/admin/temporadas/temporadasComun'
import type { DatosResultadoManual } from '@/lib/partidos/resultadoManual'
import type { OcupacionPartido } from '@/lib/partidos/ocupacionPartido'
import { fechaCorta, formatoFecha } from '@/lib/formatoFecha'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'

export type EquipoOpcion = { id: string; nombre: string; entrenadorPrincipalId: string | null }
export type EntrenadorOpcion = { id: string; nombre: string }
type CanchaOpcion = { id: string; nombre: string }
export type PabellonOpcion = { id: string; nombre: string; canchas: CanchaOpcion[] }

/**
 * Partido tal como lo edita `ModalPartido` (issue #346; feature #755 lo
 * lleva al módulo Partidos). `entrenadorId` es el asignado
 * (`partidos.entrenador_id`), no el responsable real tras una reasignación,
 * y `competicion` el texto libre de `partidos.competicion`.
 */
export type PartidoEditable = {
  id: string
  equipoId: string
  rival: string
  fechaHora: string
  /** Feature #689: la federación aún no lo ha programado (`partidos.fecha_por_confirmar`). */
  fechaPorConfirmar: boolean
  esLocal: boolean
  /** Feature #841: pabellón completo o algunas canchas; `null` si es de visitante o aún no tiene pabellón. */
  ocupacion: OcupacionPartido | null
  lugar: string | null
  direccion: string | null
  jornada: string | null
  competicion: string | null
  entrenadorId: string | null
  estado: string
  /** Feature #799: marcador actual (bloque «Resultado»), los sets por partido de su competición y si es un resultado manual. */
  setsFavor: number | null
  setsContra: number | null
  detalleSets: { favor: number; contra: number }[] | null
  /** Feature #1110: el del marcador en directo, en un partido sin federación ni resultado. Se guarda solo si alguien lo confirma. */
  resultadoPropuesto?: DatosResultadoManual | null
  setsPorPartido: number | null
  resultadoManual: boolean
  /** Origen sincronizado: el resultado manual se marca y se puede volver a pedir el oficial. */
  sincronizado: boolean
}

/**
 * Server Actions de alta, edición y cambio de estado de partidos
 * (`app/admin/temporadas/actions.ts`). Llegan por props desde la página de
 * Administración (feature #755): `PartidosExplorer` no puede importarlas,
 * porque impedirían la exportación estática de la web pública (feature
 * #728), que también lo usa.
 */
export type AccionesGestionPartidos = {
  crear: (datos: DatosPartido) => Promise<ResultadoTemporadas>
  actualizar: (partidoId: string, datos: DatosPartido) => Promise<ResultadoTemporadas>
  cambiarEstado: (partidoId: string, nuevoEstado: string) => Promise<ResultadoTemporadas>
  comprobarConflicto: (
    canchaIds: string[],
    fechaHoraISO: string,
    duracionMinutos: number,
    equipoId: string
  ) => Promise<{ ok: true; conflictos: ConflictoHorarioPartido[] } | { ok: false; error: string }>
  /** Feature #799: resultado manual (`BloqueResultadoManual`). */
  guardarResultado: (partidoId: string, datos: DatosResultadoManual) => Promise<ResultadoTemporadas>
  quitarResultado: (partidoId: string) => Promise<ResultadoTemporadas>
}

/** Opciones de los formularios de partido: equipos de la temporada activa (vacío si está cerrada), entrenadores y pabellones con sus canchas. */
export type OpcionesGestionPartidos = {
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
}

/**
 * Fecha y hora del partido. Si la federación aún no lo ha programado
 * (feature #689), la fecha de su jornada y "Fecha y hora por confirmar"
 * (feature #743).
 */
export function textoFechaPartido(partido: Pick<PartidoEditable, 'fechaHora' | 'fechaPorConfirmar'>, zona: string): string {
  if (!partido.fechaPorConfirmar) return formatoFecha(partido.fechaHora, zona)
  return `${fechaCorta(partido.fechaHora, zona)} · ${TEXTO_FECHA_POR_CONFIRMAR}`
}
