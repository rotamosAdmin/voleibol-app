import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import type { ActaLigaClub } from '@/lib/partidos/actaLiga'
import type { ProximoPartidoDeportista } from './obtenerProximoPartidoDeportista'
import { conResultadoMarcador, obtenerResultadosMarcador, type CamposMarcador } from '@/lib/marcador/resultado'
import { sqlConvocadaEnPartido, sqlEstadoConvocatoria, type EstadoConvocatoria } from './convocatoria'

/**
 * Con `resultadoProvisional` (feature #1110), `setsFavor`/`setsContra`/
 * `detalleSets` son los del marcador en directo: el partido no está
 * finalizado y manda el oficial en cuanto llega.
 */
export type PartidoCalendarioDeportista = ProximoPartidoDeportista & CamposMarcador & {
  equipoId: string
  /** Resultado en sets si el partido está `finalizado` y `origen = 'sincronizado'` (mismo criterio que `obtenerResultados.ts`, issue #467) — `null` en cualquier otro caso. */
  setsFavor: number | null
  setsContra: number | null
  /** Puntos de cada set jugado (issue #488, `partidos.set1_favor`/`set1_contra` … `set5_favor`/`set5_contra`), mismo criterio/disponibilidad que `setsFavor`/`setsContra` — `null` si el proveedor no dio este desglose. */
  detalleSets: { favor: number; contra: number }[] | null
  /** Feature #799: el marcador lo puso a mano un administrador y el organizador aún no ha publicado el suyo (`partidos.resultado_manual`). */
  resultadoManual?: boolean
  /** Feature #860: enlace al acta del organizador; solo si el partido está `finalizado` y su organizador ofrece acta (`proveedores_competicion.ofrece_acta`). */
  actaUrl?: string | null
  /** Feature #877: acta del partido de una liga del club (`partidos.acta_liga`, guardada al sincronizar), solo si está `finalizado`. En la web pública, sin ningún dato de personas. */
  actaLiga?: ActaLigaClub | null
}

/**
 * Calendario completo de partidos (pasados y futuros) de cualquiera de los
 * equipos del deportista (issue #432, `getTeamMatches`) — misma consulta
 * base que `obtenerProximoPartidoDeportista.ts`, sin acotar por fecha ni
 * estado: el llamante decide qué agrupar/ocultar, igual que
 * `app/entrenador/partido/page.tsx` con `mostrarTodas`.
 *
 * Issue #444 (`CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`)
 * amplió el resultado con los mismos campos que ya devuelve
 * `obtenerProximoPartidoDeportista` (`eventoId`, `tipoLiga`, `categoria`,
 * `competicionGrupo`, `direccion`/`pabellonDireccion`, `respuestaActual`) —
 * necesarios para poder reabrir `DetalleProximoPartidoModal` tal cual desde
 * una fila de esta lista, sin duplicar esa composición — más
 * `setsFavor`/`setsContra` para el resultado de un partido ya jugado. Issue
 * #488 añadió `jornada` (ya en `partidos`, sin ampliar el esquema) y
 * `detalleSets` (puntos por set, `partidos.set1_favor`/`set1_contra` …
 * `set5_favor`/`set5_contra`, mismo criterio/disponibilidad que
 * `setsFavor`/`setsContra`). Issue #538 añadió `tipoCompeticion`
 * (`competiciones.tipo_competicion`, ya seleccionado junto a
 * `competicionGrupo`): el badge de tipo de cada fila lo usa con preferencia
 * sobre el `tipoLiga` genérico del equipo cuando el partido está enlazado a
 * una competición sincronizada con tipo propio — antes, un equipo en dos
 * competiciones distintas mostraba la misma etiqueta en ambas (ver
 * `lib/clasificacionEquipos.ts#etiquetaTipoPartido`, docs/pantallas/deportista-familia.md).
 *
 * Feature #580: `personaDeportistaId`, mismo criterio que en
 * `obtenerProximoEntrenamientoDeportista`.
 *
 * Feature #630: con `conConvocatoriasPuntuales` (vistas de Deportista y
 * Familia) se suman los partidos de otros equipos en cuya convocatoria está
 * la deportista. Opcional porque el dashboard de Entrenador reutiliza esta
 * función para los partidos de sus equipos, y ahí no aplica.
 */
export async function obtenerCalendarioPartidosDeportista(
  equipoIds: string[],
  usuarioId: string,
  personaDeportistaId?: string,
  { conConvocatoriasPuntuales = false }: { conConvocatoriasPuntuales?: boolean } = {}
): Promise<PartidoCalendarioDeportista[]> {
  if (equipoIds.length === 0) return []

  const filtro = conConvocatoriasPuntuales ? 'equipoOConvocada' : 'equipo'
  return conTransaccion((client) => consultarPartidosCalendario(client, filtro, equipoIds, usuarioId, personaDeportistaId), usuarioId)
}

/**
 * Issue #615: mismos datos que `obtenerCalendarioPartidosDeportista`, pero
 * de unos partidos concretos y dentro de una transacción ya abierta — el
 * bloque "Hoy en el club" del Resumen (`lib/resumen/obtenerAgendaHoy.ts`)
 * los necesita para abrir `DetalleProximoPartidoModal`/
 * `DetallePartidoJugadoModal` tal cual, sin duplicar esta consulta.
 */
export async function obtenerPartidosCalendarioPorIds(
  client: PoolClient,
  partidoIds: string[],
  usuarioId: string
): Promise<PartidoCalendarioDeportista[]> {
  if (partidoIds.length === 0) return []
  return consultarPartidosCalendario(client, 'partido', partidoIds, usuarioId)
}

/**
 * Columnas de un partido que comparten `consultarPartidosCalendario` y la
 * vista `web_publica_partidos` (feature #728): misma conversión en ambos.
 */
export type FilaPartidoCalendario = {
  id: string
  evento_id: string
  rival: string
  es_local: boolean
  lugar: string | null
  direccion: string | null
  estado: string
  jornada: string | null
  origen: string
  club_id_externo: string | null
  rival_club_id_externo: string | null
  fecha_por_confirmar: boolean
  sets_favor: number | null
  sets_contra: number | null
  set1_favor: number | null
  set1_contra: number | null
  set2_favor: number | null
  set2_contra: number | null
  set3_favor: number | null
  set3_contra: number | null
  set4_favor: number | null
  set4_contra: number | null
  set5_favor: number | null
  set5_contra: number | null
  fecha_hora: string
  duracion_minutos: number | null
  equipo_id: string
  equipo_nombre: string
  tipo_liga: string | null
  categoria: string | null
  competicion_grupo: string | null
  tipo_competicion: string | null
  proveedor_code: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
  /** Feature #799. Opcionales en la vista pública: un `datos.json` anterior no los trae. */
  competicion_id?: string | null
  resultado_manual?: boolean
  posicion_propia?: number | null
  posicion_rival?: number | null
  /** Feature #860: ya filtrada (organizador con acta y partido finalizado) por la consulta y por `web_publica_partidos`. */
  acta_url?: string | null
  /** Feature #877: ya filtrada por la consulta y, en la web pública, sin datos de personas por `web_publica_partidos`. */
  acta_liga?: ActaLigaClub | null
}

const CONDICION_FILTRO = {
  equipo: 'e.equipo_id = any($1::uuid[])',
  equipoOConvocada: `(e.equipo_id = any($1::uuid[]) or ${sqlConvocadaEnPartido('coalesce($3::uuid, (select persona_id from usuarios where id = $2))')})`,
  partido: 'p.id = any($1::uuid[])',
} as const

async function consultarPartidosCalendario(
  client: PoolClient,
  filtro: keyof typeof CONDICION_FILTRO,
  ids: string[],
  usuarioId: string,
  personaDeportistaId?: string
): Promise<PartidoCalendarioDeportista[]> {
  const { rows } = await client.query<
    FilaPartidoCalendario & {
      asistencia_estado: 'confirmado' | 'rechazado' | 'pendiente' | null
      asistencia_motivo: string | null
      convocatoria: EstadoConvocatoria | null
    }
  >(
    `select
       p.id, p.evento_id, p.rival, p.es_local, p.lugar, p.direccion, p.estado, p.jornada,
       p.origen, p.club_id_externo, p.rival_club_id_externo, p.fecha_por_confirmar,
       p.sets_favor, p.sets_contra,
       p.set1_favor, p.set1_contra, p.set2_favor, p.set2_contra, p.set3_favor, p.set3_contra,
       p.set4_favor, p.set4_contra, p.set5_favor, p.set5_contra,
       p.competicion_id, p.resultado_manual, p.posicion_propia, p.posicion_rival,
       case when pc.ofrece_acta and p.estado = 'finalizado' then p.acta_url end as acta_url,
       case when p.estado = 'finalizado' then p.acta_liga end as acta_liga,
       e.fecha_hora, e.duracion_minutos,
       eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
       c.grupo as competicion_grupo, c.tipo_competicion,
       pc.code as proveedor_code,
       ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
       ae.estado as asistencia_estado, ae.motivo as asistencia_motivo,
       ${sqlEstadoConvocatoria('coalesce($3::uuid, (select persona_id from usuarios where id = $2))')} as convocatoria
     from partidos p
     join eventos e on e.id = p.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join competiciones c on c.id = p.competicion_id
     left join proveedores_competicion pc on pc.id = c.proveedor_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
     left join asistencias_evento ae on ae.evento_id = e.id and ae.deportista_id = coalesce($3::uuid, (select persona_id from usuarios where id = $2))
     where ${CONDICION_FILTRO[filtro]}
     order by e.fecha_hora asc`,
    [ids, usuarioId ?? null, personaDeportistaId ?? null]
  )

  const marcadores = await obtenerResultadosMarcador(client, rows.map((p) => p.id))

  return rows.map((p) => ({
    ...conResultadoMarcador(mapearPartidoCalendario(p), marcadores.get(p.id)),
    respuestaActual:
      p.asistencia_estado && p.asistencia_estado !== 'pendiente'
        ? { estado: p.asistencia_estado, motivo: p.asistencia_motivo }
        : null,
    convocatoria: p.convocatoria,
  }))
}

/**
 * Fila de partido → `PartidoCalendarioDeportista` sin lo propio de quien
 * consulta (respuesta de asistencia y convocatoria, que añade el llamante).
 * La comparte la web pública (feature #728, `lib/webPublica/`).
 */
export function mapearPartidoCalendario(p: FilaPartidoCalendario): Omit<PartidoCalendarioDeportista, 'respuestaActual' | 'convocatoria'> {
  return {
    id: p.id,
    eventoId: p.evento_id,
    rival: p.rival,
    esLocal: p.es_local,
    fechaHora: p.fecha_hora,
    fechaPorConfirmar: p.fecha_por_confirmar,
    duracionMinutos: p.duracion_minutos,
    estado: p.estado,
    equipoId: p.equipo_id,
    equipoNombre: p.equipo_nombre,
    tipoLiga: p.tipo_liga,
    categoria: p.categoria,
    competicionGrupo: p.competicion_grupo,
    tipoCompeticion: p.tipo_competicion,
    jornada: p.jornada,
    lugar: p.lugar,
    direccion: p.direccion,
    pabellonNombre: p.es_local ? p.pabellon_nombre : null,
    pabellonDireccion: p.es_local ? p.pabellon_direccion : null,
    canchaNombre: p.es_local ? p.cancha_nombre : null,
    origen: p.origen,
    clubIdExterno: p.club_id_externo,
    rivalClubIdExterno: p.rival_club_id_externo,
    proveedorCode: p.proveedor_code,
    setsFavor: p.sets_favor,
    setsContra: p.sets_contra,
    detalleSets: construirDetalleSets(p),
    competicionId: p.competicion_id ?? null,
    resultadoManual: p.resultado_manual ?? false,
    posicionPropia: p.posicion_propia ?? null,
    posicionRival: p.posicion_rival ?? null,
    actaUrl: p.acta_url ?? null,
    actaLiga: p.acta_liga ?? null,
  }
}

/** Arma el desglose por set (issue #488) a partir de las 5 parejas de columnas fijas de `partidos` — `null` en cuanto falta un set (sin agujeros: un proveedor los da en orden desde el primero). */
function construirDetalleSets(p: {
  set1_favor: number | null
  set1_contra: number | null
  set2_favor: number | null
  set2_contra: number | null
  set3_favor: number | null
  set3_contra: number | null
  set4_favor: number | null
  set4_contra: number | null
  set5_favor: number | null
  set5_contra: number | null
}): { favor: number; contra: number }[] | null {
  const pares = [
    [p.set1_favor, p.set1_contra],
    [p.set2_favor, p.set2_contra],
    [p.set3_favor, p.set3_contra],
    [p.set4_favor, p.set4_contra],
    [p.set5_favor, p.set5_contra],
  ] as const

  const sets: { favor: number; contra: number }[] = []
  for (const [favor, contra] of pares) {
    if (favor === null || contra === null) break
    sets.push({ favor, contra })
  }
  return sets.length > 0 ? sets : null
}
