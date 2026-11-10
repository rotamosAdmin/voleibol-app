import type { EstadoPartido } from '../../estadosPartido'
import type { ActaLigaClub } from '../../partidos/actaLiga'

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
  /**
   * Id del equipo propio en el organizador (`competiciones.equipo_externo`):
   * solo lo usan los organizadores que no asocian equipos a un club (Clupik,
   * feature #1062); `null` en el resto, que reconocen al club por su id.
   */
  equipoExterno?: string | null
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
  /**
   * Tipo de competición del proveedor (issue #501), p. ej. "Federadas" o
   * "Copa CAM" en FMVB — texto libre, igual que `categoria`/`genero`, no un
   * catálogo propio. `undefined`/`null` en proveedores que no distinguen más
   * de un tipo (CSVAdapter/ManualAdapter, que ni siquiera tienen catálogo).
   */
  tipoCompeticion?: string | null
}

// DTO de `getFixtures()`: un partido programado. `lugar` es texto libre del
// proveedor — un adaptador externo no conoce nuestras canchas/pabellones
// (mismo criterio que ya usa `crearPartido` para partidos de visitante,
// app/admin/temporadas/actions.ts).
//
// `clubIdExterno`/`rivalClubIdExterno` (issue #460, escudos de "Próximo
// partido"): igual que `rival`, ya normalizados a la perspectiva del equipo
// propio. `null` en proveedores que no distinguen id de club (CSVAdapter,
// ManualAdapter) — CompetitionService no escribe escudo alguno en ese caso.
//
// `fechaPorConfirmar` (feature #689, `partidos.fecha_por_confirmar`): el
// proveedor ya publica el partido pero todavía no lo ha programado —
// `fechaHoraISO` es solo la fecha de referencia de su jornada (a las 00:00).
// `undefined` equivale a `false` (CSVAdapter/ManualAdapter siempre dan fecha
// real).
export type FixtureDTO = {
  externalId: string
  rival: string
  fechaHoraISO: string
  esLocal: boolean
  jornada: string | null
  lugar: string | null
  clubIdExterno: string | null
  rivalClubIdExterno: string | null
  fechaPorConfirmar?: boolean
}

// DTO de `getResults()`: issue #391, solo distingue el estado del partido —
// CompetitionService vuelca `estado` directamente en `partidos.estado`. Un
// adaptador que no distinga más que "jugado o no" (CSVAdapter, ManualAdapter)
// solo devuelve entradas con estado 'finalizado'; el resto de partidos no
// cambia de estado en esa sincronización.
//
// `setsFavor`/`setsContra` (issue #467, `partidos.sets_favor`/`sets_contra`):
// marcador en sets desde la perspectiva del equipo propio, igual que
// `FixtureDTO.rival` ya normaliza a esa perspectiva. `undefined`/`null` en
// ambos si el proveedor no distingue más que el estado (CSVAdapter,
// ManualAdapter) — CompetitionService no toca las columnas de sets en ese caso.
//
// `detalleSets` (issue #488, `partidos.set1_favor`/`set1_contra` …
// `set5_favor`/`set5_contra`): puntos de cada set jugado, mismo orden y
// perspectiva "favor/contra" que `setsFavor`/`setsContra` — no la acta de
// partido (issue #281, épica #24, pendiente), solo el desglose que un
// proveedor como FMVB ya da junto al resultado. `undefined`/`null`/`[]` si
// el proveedor no lo distingue.
export type ResultadoDTO = {
  externalId: string
  estado: EstadoPartido
  setsFavor?: number | null
  setsContra?: number | null
  detalleSets?: { favor: number; contra: number }[] | null
  /** Feature #877: acta del partido, solo de la liga del club (`LigaAdapter`); el resto de organizadores dan un enlace (`obtenerActa`). */
  acta?: ActaLigaClub | null
}

// DTO de `getCompetitionMatches()` (feature #868): un partido cualquiera del
// grupo, no solo de nuestro equipo. A diferencia de `FixtureDTO`/`ResultadoDTO`
// no está normalizado a nuestra perspectiva: local y visitante tal cual los da
// el organizador, y los sets/puntos de cada uno en su orden. Los sets solo
// vienen con `estado: 'finalizado'`.
export type PartidoCompeticionDTO = {
  externalId: string
  jornada: string | null
  fechaHoraISO: string
  fechaPorConfirmar: boolean
  localNombre: string
  localClubIdExterno: string | null
  visitanteNombre: string
  visitanteClubIdExterno: string | null
  estado: EstadoPartido
  setsLocal?: number | null
  setsVisitante?: number | null
  detalleSets?: { local: number; visitante: number }[] | null
}

// DTO de `getStandings()`: una fila de la clasificación. Mismos campos que
// `clasificaciones` salvo `equipo_id` (lo resuelve CompetitionService,
// priorizando `clubIdExterno` cuando el proveedor lo da y si no comparando
// `equipoNombre` con el equipo propio de la competición).
//
// `clubIdExterno`/`esEquipoPropio` (issue #477, escudos y resaltado de
// "Clasificación"): `clubIdExterno` es, igual que `FixtureDTO.clubIdExterno`,
// el id de club del proveedor externo para esta fila (para el escudo).
// `esEquipoPropio` la resuelve el adaptador comparando ids (mismo criterio
// que `esLocal` en `getFixtures`), más fiable que comparar `equipoNombre`
// contra el nombre guardado en `equipos`. Ambos quedan `null`/`false` en
// proveedores que no distinguen id de club (CSVAdapter, ManualAdapter) —
// CompetitionService sigue resolviendo el equipo propio por nombre en ese
// caso, y no escribe escudo alguno.
export type ClasificacionDTO = {
  equipoNombre: string
  posicion: number | null
  puntos: number | null
  partidosJugados: number | null
  partidosGanados: number | null
  partidosPerdidos: number | null
  clubIdExterno: string | null
  esEquipoPropio: boolean
} & DesgloseClasificacion

/**
 * Resto de la clasificación completa (feature #742): ganados 3-0/3-1
 * (`partidosGanados3`) y 3-2 (`partidosGanados2`), perdidos 2-3
 * (`partidosPerdidos1`) y 0-3/1-3 (`partidosPerdidos0`), sets y puntos a
 * favor y en contra. Opcionales: solo los dan FMVB/RFEVB, y un `datos.json`
 * de la web pública generado antes de la #742 no los trae.
 */
export type DesgloseClasificacion = {
  partidosGanados3?: number | null
  partidosGanados2?: number | null
  partidosPerdidos1?: number | null
  partidosPerdidos0?: number | null
  setsFavor?: number | null
  setsContra?: number | null
  puntosFavor?: number | null
  puntosContra?: number | null
}

// Un nodo de la exploración en cascada del catálogo completo del proveedor
// (issue #524) — {id, nombre} listo para un `<option>`, mismo shape en los
// 5 niveles (tipo/competición/división/fase/grupo).
export type OpcionCatalogoExterno = { id: string; nombre: string }

// Un pabellón del catálogo del proveedor asociado al club (issue #509,
// `getPabellonesClub`) — fuera de la interfaz `CompetitionProvider` (no es
// un concepto de competición, es de club) pero compartido por
// `FMVBAdapter`/`RFEVBAdapter` igual que `PabellonesActions` ya comparte
// otros DTOs de este fichero. `direccion`/`poblacion`/`codigoPostal` vienen
// sueltos porque así los da el proveedor — se componen en un único texto al
// elegir uno (ver `app/admin/pabellones/SelectorDireccionFederacion.tsx`).
export type PabellonExternoDTO = {
  externalId: string
  nombre: string
  direccion: string | null
  poblacion: string | null
  codigoPostal: string | null
}

/**
 * Un dato que el organizador necesita para identificar al club en una
 * temporada (feature #750, `temporada_organizadores.configuracion`): lo
 * declara el adaptador y la pantalla de Temporadas pinta un campo por cada
 * uno, sin conocer el proveedor. `entero`: solo dígitos, se guarda como
 * texto; `listaEnteros`: dígitos separados por comas, se guarda como array
 * de textos. La validación es `validarConfiguracionOrganizador`
 * (lib/temporadas/organizadoresTemporada.ts).
 */
export type CampoConfiguracionOrganizador = {
  clave: string
  etiqueta: string
  tipo: 'entero' | 'listaEnteros'
  obligatorio: boolean
  ayuda?: string
}

/**
 * Datos del club de un organizador en una temporada (feature #751): con lo
 * que se construyen FMVBAdapter/RFEVBAdapter, en vez de leer variables de
 * entorno. Lo resuelve el llamante (lib/competiciones/contextoOrganizador.ts).
 */
export type ContextoOrganizador = {
  temporada: { id: string; nombre: string }
  /** `proveedores_competicion.nombre` (FMVB, RFEVB), para los mensajes de error. */
  proveedorNombre: string
  /** `temporada_organizadores.configuracion`; `null` si el organizador no está habilitado en la temporada. */
  configuracion: Record<string, string | string[]> | null
}

export interface CompetitionProvider {
  /**
   * Datos del club que pide este organizador en cada temporada (feature
   * #750). `undefined` o `[]` si no necesita ninguno (ManualAdapter,
   * CSVAdapter). El adaptador los recibe al construirse (`ContextoOrganizador`,
   * feature #751).
   */
  readonly camposConfiguracion?: readonly CampoConfiguracionOrganizador[]
  /**
   * Logo del organizador (feature #762): ruta en `public/organizadores/`. Es
   * de la federación y el mismo para todos los clubes, así que viaja con el
   * código, no en la base de datos ni editable. Sin él (Manual, CSV), el
   * bloque «Organizadores» de Temporadas pinta el icono genérico.
   */
  readonly escudoOrganizador?: string

  listCompetitions(temporadaExterna: string): Promise<CompeticionCatalogoDTO[]>
  getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]>
  getResults(ref: CompetitionRef): Promise<ResultadoDTO[]>
  getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]>

  /**
   * Todos los partidos del grupo (feature #868), para los resultados del
   * resto de la jornada y el historial del rival. Solo lo implementan los
   * adaptadores que ya descargan el calendario completo (FMVBAdapter,
   * RFEVBAdapter); sin él, CompetitionService no guarda nada.
   */
  getCompetitionMatches?(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]>

  /**
   * Enlace al acta de un partido finalizado (feature #860), o `null` si el
   * organizador todavía no la ha publicado. Solo lo implementan los
   * adaptadores de organizadores que dan acta (FMVBAdapter); además
   * `proveedores_competicion.ofrece_acta` decide si CompetitionService lo
   * llama. Puede lanzar: un fallo no impide sincronizar el resto.
   */
  obtenerActa?(externalId: string): Promise<string | null>

  /**
   * Busca una única competición del catálogo del proveedor por su
   * `externalId` (issue #524) — usado para resolver/cachear el grupo que el
   * admin ha localizado navegando la exploración en cascada de abajo
   * (`listarTiposCatalogo`.../`listarGruposDeFase`), sin otra llamada a la
   * API: ya trae `categoria`/`genero`/`división`/`tipoCompeticion`
   * normalizados desde el nombre de competición, igual que
   * `listCompetitions()`. Devuelve `null` si el proveedor no encuentra esa
   * competición; sin implementar (`undefined`) en proveedores sin este
   * concepto de búsqueda directa (ManualAdapter/CSVAdapter, sin catálogo).
   */
  buscarPorId?(externalId: string): Promise<CompeticionCatalogoDTO | null>

  /**
   * Exploración en cascada del catálogo COMPLETO del proveedor (issue #524),
   * igual que el propio buscador público de la federación (Tipo →
   * Competición → División → Fase → Grupo) — vía de escape cuando
   * `listCompetitions()` (limitado a lo descubierto para el club vía
   * `getEquiposByClubDeVoley`/los ids de grupo de RFEVB de la temporada) no trae una competición que
   * el club sí tiene de verdad. Deliberadamente NO existe un método que
   * traiga el catálogo entero de una vez: comprobado contra la API real de
   * FMVB, un solo tipo de competición ("Federadas") ya son ~275 grupos en
   * 167 llamadas encadenadas — cada nivel se pide solo cuando el admin ya
   * eligió el anterior. El grupo final elegido se resuelve con
   * `buscarPorId()`. Sin implementar en ManualAdapter/CSVAdapter (sin
   * catálogo).
   */
  listarTiposCatalogo?(): Promise<OpcionCatalogoExterno[]>
  listarCompeticionesDeTipo?(tipoId: string): Promise<OpcionCatalogoExterno[]>
  listarDivisionesDeCompeticion?(competicionId: string): Promise<OpcionCatalogoExterno[]>
  listarFasesDeDivision?(divisionId: string): Promise<OpcionCatalogoExterno[]>
  listarGruposDeFase?(faseId: string): Promise<OpcionCatalogoExterno[]>

  /**
   * Equipos de una competición del catálogo, para que el admin elija el
   * propio al enlazarla (`competiciones.equipo_externo`, feature #1063). Solo
   * lo implementan los organizadores que no asocian equipos a un club
   * (Clupik); el resto reconoce al club por su id.
   */
  listarEquiposExternos?(ref: CompetitionRef): Promise<OpcionCatalogoExterno[]>
}
