import type { PoolClient } from 'pg'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { SQL_PARTIDO_ASIGNADO_AL_USUARIO } from './arbitrosLigaDb'
import { type EstadoPartidoLiga, type SetLiga, type TiempoMuertoLiga } from './resultadoPartidoLiga'

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

export type PartidoLigaVista = {
  id: string
  ligaId: string
  ligaNombre: string
  temporadaNombre: string
  jornadaNumero: number
  /** ISO. */
  fechaHora: string
  pabellonNombre: string
  canchaNombre: string
  localId: string
  visitanteId: string
  localNombre: string
  visitanteNombre: string
  /** Escudo del club de cada equipo (URL de Storage), `null` si no tiene. */
  localEscudoUrl: string | null
  visitanteEscudoUrl: string | null
  estado: EstadoPartidoLiga
  /** Sets ganados por cada lado; `null` sin marcador. */
  setsLocal: number | null
  setsVisitante: number | null
  /** Puntos de cada set anotado, desde el local. */
  sets: SetLiga[]
  /** Participante que no se presentó (partido anulado o 0-2), si lo hubo. */
  ausenteId: string | null
  /** ISO. Hora a la que se empezó el partido (feature #876), `null` si no ha empezado. */
  inicioEn: string | null
  /** ISO. Hora a la que se finalizó, `null` mientras no lo esté. */
  finEn: string | null
  reglas: { setsPartido: number; puntosSet: number; puntosSetDecisivo: number; diferenciaMinima: number; tiemposMuertosSet: number }
  /** Tiempos muertos pedidos (feature #1019), en orden: el set (1 = primero) y el equipo que lo pidió. */
  tiemposMuertos: TiempoMuertoLiga[]
}

export type FilaPartido = {
  id: string
  liga_id: string
  liga_nombre: string
  temporada_nombre: string
  jornada_numero: number
  fecha_hora: Date | string
  pabellon_nombre: string
  cancha_nombre: string
  local_id: string
  visitante_id: string
  local_nombre: string
  visitante_nombre: string
  local_escudo_url: string | null
  visitante_escudo_url: string | null
  estado: EstadoPartidoLiga
  sets_local: number | null
  sets_visitante: number | null
  ausente_id: string | null
  inicio_en: Date | string | null
  fin_en: Date | string | null
  sets_partido: number
  puntos_set: number
  puntos_set_decisivo: number
  diferencia_minima: number
  tiempos_muertos_set: number
  tiempos_muertos: TiempoMuertoLiga[]
} & Record<`set${1 | 2 | 3 | 4 | 5}_${'local' | 'visitante'}`, number | null>

export const COLUMNAS_SETS = [1, 2, 3, 4, 5].flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`]).join(', ')

export const CONSULTA_PARTIDOS = `
  select lpa.id, e.proveedor_id as liga_id, pr.nombre as liga_nombre, t.nombre as temporada_nombre,
         j.numero as jornada_numero, lpa.fecha_hora,
         coalesce(p.nombre, lp.nombre) as pabellon_nombre,
         case lpa.cancha when 1 then coalesce(c1.nombre, lp.cancha_1_nombre)
                         else coalesce(c2.nombre, lp.cancha_2_nombre) end as cancha_nombre,
         lpa.local_id, lpa.visitante_id,
         coalesce(el.nombre, pl.nombre) as local_nombre,
         coalesce(ev.nombre, pv.nombre) as visitante_nombre,
         case when pl.equipo_id is not null then cl.escudo_url else lcl.escudo_url end as local_escudo_url,
         case when pv.equipo_id is not null then cv.escudo_url else lcv.escudo_url end as visitante_escudo_url,
         lpa.estado, lpa.sets_local, lpa.sets_visitante, lpa.ausente_id, lpa.inicio_en, lpa.fin_en, ${COLUMNAS_SETS},
         e.sets_partido, e.puntos_set, e.puntos_set_decisivo, e.diferencia_minima, e.tiempos_muertos_set,
         coalesce((select json_agg(json_build_object('set', tm.set_numero, 'equipo', tm.equipo) order by tm.id)
                     from liga_partidos_tiempos_muertos tm where tm.partido_id = lpa.id), '[]') as tiempos_muertos
    from liga_partidos lpa
    join liga_ediciones e on e.id = lpa.edicion_id
    join proveedores_competicion pr on pr.id = e.proveedor_id
    join temporadas t on t.id = e.temporada_id
    join liga_jornadas j on j.id = lpa.jornada_id
    join liga_pabellones lp on lp.id = j.liga_pabellon_id
    left join pabellones p on p.id = lp.pabellon_id
    left join canchas c1 on c1.id = lp.cancha_1_id
    left join canchas c2 on c2.id = lp.cancha_2_id
    join liga_participantes pl on pl.id = lpa.local_id
    left join equipos el on el.id = pl.equipo_id
    join liga_clubes lcl on lcl.id = pl.liga_club_id
    left join clubes cl on cl.id = pl.club_id
    join liga_participantes pv on pv.id = lpa.visitante_id
    left join equipos ev on ev.id = pv.equipo_id
    join liga_clubes lcv on lcv.id = pv.liga_club_id
    left join clubes cv on cv.id = pv.club_id`

export function aVista(f: FilaPartido): PartidoLigaVista {
  const sets: SetLiga[] = []
  for (const n of [1, 2, 3, 4, 5] as const) {
    const local = f[`set${n}_local`]
    const visitante = f[`set${n}_visitante`]
    if (local === null || visitante === null) break
    sets.push({ local, visitante })
  }
  return {
    id: f.id,
    ligaId: f.liga_id,
    ligaNombre: f.liga_nombre,
    temporadaNombre: f.temporada_nombre,
    jornadaNumero: f.jornada_numero,
    fechaHora: new Date(f.fecha_hora).toISOString(),
    pabellonNombre: f.pabellon_nombre,
    canchaNombre: f.cancha_nombre,
    localId: f.local_id,
    visitanteId: f.visitante_id,
    localNombre: f.local_nombre,
    visitanteNombre: f.visitante_nombre,
    localEscudoUrl: f.local_escudo_url,
    visitanteEscudoUrl: f.visitante_escudo_url,
    estado: f.estado,
    setsLocal: f.sets_local,
    setsVisitante: f.sets_visitante,
    sets,
    ausenteId: f.ausente_id,
    inicioEn: f.inicio_en ? new Date(f.inicio_en).toISOString() : null,
    finEn: f.fin_en ? new Date(f.fin_en).toISOString() : null,
    reglas: {
      setsPartido: f.sets_partido,
      puntosSet: f.puntos_set,
      puntosSetDecisivo: f.puntos_set_decisivo,
      diferenciaMinima: f.diferencia_minima,
      tiemposMuertosSet: f.tiempos_muertos_set,
    },
    tiemposMuertos: f.tiempos_muertos,
  }
}

/**
 * Partidos de todas las ligas en temporadas abiertas, por fecha, o los de
 * una edición (cualquiera que sea su temporada). Solo los
 * datos del partido (equipos por nombre): nada de personas. Con
 * `soloAsignados` (feature #875), solo los que cubre una asignación del
 * usuario de la sesión: lo que ve un árbitro.
 */
export async function obtenerPartidosLiga(
  client: PoolClient,
  edicionId?: string,
  { soloAsignados = false }: { soloAsignados?: boolean } = {}
): Promise<PartidoLigaVista[]> {
  const { rows } = await client.query<FilaPartido>(
    `${CONSULTA_PARTIDOS}
      where ${edicionId ? 'lpa.edicion_id = $1' : 'not t.cerrada'}${soloAsignados ? ` and ${SQL_PARTIDO_ASIGNADO_AL_USUARIO}` : ''}
      order by lpa.fecha_hora, j.numero, lpa.cancha`,
    edicionId ? [edicionId] : []
  )
  return rows.map(aVista)
}

/** Un partido por id, o `null`. Con `bloquear`, bloquea su fila para el resto de la transacción. */
export async function obtenerPartido(client: PoolClient, partidoId: string, bloquear = false): Promise<{ vista: PartidoLigaVista; temporadaId: string } | null> {
  if (bloquear) {
    // `for update` no admite los joins externos de la consulta: se bloquea la fila aparte.
    await client.query('select 1 from liga_partidos where id = $1 for update', [partidoId])
  }
  const { rows } = await client.query<FilaPartido & { temporada_id: string }>(
    `${CONSULTA_PARTIDOS.replace('select lpa.id,', 'select lpa.id, e.temporada_id,')} where lpa.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  return fila ? { vista: aVista(fila), temporadaId: fila.temporada_id } : null
}

export const ERROR_NO_EXISTE = 'El partido ya no existe. Recarga la página.'

/** Partido bloqueado y comprobado: existe y su temporada sigue abierta. */
export async function partidoEditable(client: PoolClient, partidoId: string): Promise<Resultado<{ partido: PartidoLigaVista }>> {
  const encontrado = await obtenerPartido(client, partidoId, true)
  if (!encontrado) return { ok: false, error: ERROR_NO_EXISTE }
  const errorTemporada = await errorTemporadaCerradaPorId(client, encontrado.temporadaId)
  if (errorTemporada) return { ok: false, error: errorTemporada }
  return { ok: true, partido: encontrado.vista }
}

export const NUMEROS_SET = [1, 2, 3, 4, 5] as const
