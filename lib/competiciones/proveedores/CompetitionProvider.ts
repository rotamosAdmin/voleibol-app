import type { EstadoPartido } from '../../estadosPartido'

// Interfaz común a todo adaptador de competición externa (issue #358, Fase A
// del análisis #356). CompetitionService (../CompetitionService.ts) solo
// conoce esta interfaz — nunca un adaptador concreto — para poder
// intercambiarlos (ManualAdapter/CSVAdapter hoy, FMVBAdapter/RFEVBAdapter
// más adelante) sin tocarlo.

// Referencia a una competición en el sistema del proveedor: el mismo par
// que identifica una fila de `competiciones`/`catalogo_competiciones_proveedor`
// (docs/schema.sql) junto a `proveedor_id`.
export type CompetitionRef = {
  externalId: string
  temporadaExterna: string
}

// DTO de `listCompetitions()`: una competición del catálogo del proveedor,
// antes de que el admin la enlace a un equipo propio. Mismos campos que
// `catalogo_competiciones_proveedor` salvo `proveedor_id`/`actualizado_en`
// (los pone CompetitionService al hacer el upsert).
export type CompeticionCatalogoDTO = {
  externalId: string
  temporadaExterna: string
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
}

// DTO de `getFixtures()`: un partido programado. `lugar` es texto libre del
// proveedor — un adaptador externo no conoce nuestras canchas/pabellones
// (mismo criterio que ya usa `crearPartido` para partidos de visitante,
// app/admin/temporadas/actions.ts).
export type FixtureDTO = {
  externalId: string
  rival: string
  fechaHoraISO: string
  esLocal: boolean
  jornada: string | null
  lugar: string | null
}

// DTO de `getResults()`: `partidos` no tiene columna de marcador todavía
// (docs/schema.sql), así que esto solo distingue el estado del partido
// (issue #391) — CompetitionService vuelca `estado` directamente en
// `partidos.estado`. Un adaptador que no distinga más que "jugado o no"
// (CSVAdapter, ManualAdapter) solo devuelve entradas con estado
// 'finalizado'; el resto de partidos no cambia de estado en esa sincronización.
export type ResultadoDTO = {
  externalId: string
  estado: EstadoPartido
}

// DTO de `getStandings()`: una fila de la clasificación. Mismos campos que
// `clasificaciones` salvo `equipo_id` (lo resuelve CompetitionService
// comparando `equipoNombre` con el equipo propio de la competición).
export type ClasificacionDTO = {
  equipoNombre: string
  posicion: number | null
  puntos: number | null
  partidosJugados: number | null
  partidosGanados: number | null
  partidosPerdidos: number | null
}

export interface CompetitionProvider {
  listCompetitions(temporadaExterna: string): Promise<CompeticionCatalogoDTO[]>
  getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]>
  getResults(ref: CompetitionRef): Promise<ResultadoDTO[]>
  getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]>
}
