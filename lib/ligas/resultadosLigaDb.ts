import type { PoolClient } from 'pg'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import {
  puedeCambiarEstado,
  setsDeIncomparecencia,
  validarMarcadorFinal,
  validarMarcadorParcial,
  contarSets,
  errorDeSet,
  type Actor,
  type DecisionNoPresentado,
  type EstadoPartidoLiga,
  type SetLiga,
} from './resultadoPartidoLiga'

/**
 * Resultados de los partidos de liga (feature #831). Los permisos
 * (`introducirResultadosLiga`; `gestionarDeportivo` para anular un no
 * presentado) los comprueba el llamante (Server Actions de
 * app/arbitro/actions.ts). Aquí vive el estado del partido, su marcador por
 * sets y la huella en el cuadrante (`eventos` + `partidos`, `origen =
 * 'liga'`) de los partidos con algún equipo propio.
 */

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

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
  estado: EstadoPartidoLiga
  /** Sets ganados por cada lado; `null` sin marcador. */
  setsLocal: number | null
  setsVisitante: number | null
  /** Puntos de cada set anotado, desde el local. */
  sets: SetLiga[]
  /** Participante que no se presentó (partido anulado o 0-2), si lo hubo. */
  ausenteId: string | null
  reglas: { setsPartido: number; puntosSet: number; puntosSetDecisivo: number; diferenciaMinima: number }
}

type FilaPartido = {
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
  estado: EstadoPartidoLiga
  sets_local: number | null
  sets_visitante: number | null
  ausente_id: string | null
  sets_partido: number
  puntos_set: number
  puntos_set_decisivo: number
  diferencia_minima: number
} & Record<`set${1 | 2 | 3 | 4 | 5}_${'local' | 'visitante'}`, number | null>

const COLUMNAS_SETS = [1, 2, 3, 4, 5].flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`]).join(', ')

const CONSULTA_PARTIDOS = `
  select lpa.id, e.proveedor_id as liga_id, pr.nombre as liga_nombre, t.nombre as temporada_nombre,
         j.numero as jornada_numero, lpa.fecha_hora,
         coalesce(p.nombre, lp.nombre) as pabellon_nombre,
         case lpa.cancha when 1 then coalesce(c1.nombre, lp.cancha_1_nombre)
                         else coalesce(c2.nombre, lp.cancha_2_nombre) end as cancha_nombre,
         lpa.local_id, lpa.visitante_id,
         coalesce(el.nombre, pl.nombre) as local_nombre,
         coalesce(ev.nombre, pv.nombre) as visitante_nombre,
         lpa.estado, lpa.sets_local, lpa.sets_visitante, lpa.ausente_id, ${COLUMNAS_SETS},
         e.sets_partido, e.puntos_set, e.puntos_set_decisivo, e.diferencia_minima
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
    join liga_participantes pv on pv.id = lpa.visitante_id
    left join equipos ev on ev.id = pv.equipo_id`

function aVista(f: FilaPartido): PartidoLigaVista {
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
    estado: f.estado,
    setsLocal: f.sets_local,
    setsVisitante: f.sets_visitante,
    sets,
    ausenteId: f.ausente_id,
    reglas: {
      setsPartido: f.sets_partido,
      puntosSet: f.puntos_set,
      puntosSetDecisivo: f.puntos_set_decisivo,
      diferenciaMinima: f.diferencia_minima,
    },
  }
}

/**
 * Partidos de todas las ligas en temporadas abiertas, por fecha, o los de
 * una edición (cualquiera que sea su temporada). Solo los
 * datos del partido (equipos por nombre): nada de personas.
 */
export async function obtenerPartidosLiga(client: PoolClient, edicionId?: string): Promise<PartidoLigaVista[]> {
  const { rows } = await client.query<FilaPartido>(
    `${CONSULTA_PARTIDOS}
      where ${edicionId ? 'lpa.edicion_id = $1' : 'not t.cerrada'}
      order by lpa.fecha_hora, j.numero, lpa.cancha`,
    edicionId ? [edicionId] : []
  )
  return rows.map(aVista)
}

/** Un partido por id, o `null`. Con `bloquear`, bloquea su fila para el resto de la transacción. */
async function obtenerPartido(client: PoolClient, partidoId: string, bloquear = false): Promise<{ vista: PartidoLigaVista; temporadaId: string } | null> {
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

const ERROR_NO_EXISTE = 'El partido ya no existe. Recarga la página.'

/** Partido bloqueado y comprobado: existe y su temporada sigue abierta. */
async function partidoEditable(client: PoolClient, partidoId: string): Promise<Resultado<{ partido: PartidoLigaVista }>> {
  const encontrado = await obtenerPartido(client, partidoId, true)
  if (!encontrado) return { ok: false, error: ERROR_NO_EXISTE }
  const errorTemporada = await errorTemporadaCerradaPorId(client, encontrado.temporadaId)
  if (errorTemporada) return { ok: false, error: errorTemporada }
  return { ok: true, partido: encontrado.vista }
}

/** Columnas que escribe un resultado, en el orden de `valoresDeResultado`. */
const COLUMNAS_RESULTADO = [
  'estado',
  'sets_local',
  'sets_visitante',
  ...[1, 2, 3, 4, 5].flatMap((n) => [`set${n}_local`, `set${n}_visitante`]),
  'ausente_id',
]
const ASIGNACION_RESULTADO = COLUMNAS_RESULTADO.map((columna, i) => `${columna} = $${i + 1}`).join(', ')

type CambiosResultado = {
  estado: EstadoPartidoLiga
  sets: readonly SetLiga[]
  marcador: { setsLocal: number; setsVisitante: number } | null
  ausenteId: string | null
}

/** Escribe estado, marcador y ausente de un partido y deja la huella del cuadrante al día. */
async function escribirResultado(client: PoolClient, partido: PartidoLigaVista, cambios: CambiosResultado): Promise<void> {
  const sets = [0, 1, 2, 3, 4].flatMap((i) => [cambios.sets[i]?.local ?? null, cambios.sets[i]?.visitante ?? null])
  await client.query(`update liga_partidos set ${ASIGNACION_RESULTADO} where id = $${COLUMNAS_RESULTADO.length + 1}`, [
    cambios.estado,
    cambios.marcador?.setsLocal ?? null,
    cambios.marcador?.setsVisitante ?? null,
    ...sets,
    cambios.ausenteId,
    partido.id,
  ])
  await sincronizarHuella(client, partido.id, cambios.estado, cambios.sets, cambios.marcador)
}

/**
 * La huella del cuadrante (un `eventos` + `partidos` por equipo propio) sigue
 * al partido de liga: finalizado lleva el marcador desde el equipo propio; no
 * jugado se cancela (y libera la cancha); cualquier otro estado la deja
 * como al crearla. Un partido sin equipos propios no tiene huella.
 */
async function sincronizarHuella(
  client: PoolClient,
  ligaPartidoId: string,
  estado: EstadoPartidoLiga,
  sets: readonly SetLiga[],
  marcador: { setsLocal: number; setsVisitante: number } | null
): Promise<void> {
  const { rows } = await client.query<{ partido_id: string; evento_id: string; equipo_id: string; local_equipo_id: string | null }>(
    `select p.id as partido_id, e.id as evento_id, e.equipo_id, pl.equipo_id as local_equipo_id
       from eventos e
       join partidos p on p.evento_id = e.id
       join liga_partidos lpa on lpa.id = e.liga_partido_id
       join liga_participantes pl on pl.id = lpa.local_id
      where e.liga_partido_id = $1`,
    [ligaPartidoId]
  )
  for (const fila of rows) {
    // Desde el equipo propio: si es el local del partido de liga, sus sets son los del local.
    const propioEsLocal = fila.equipo_id === fila.local_equipo_id
    const desdePropio = sets.map((s) => (propioEsLocal ? { favor: s.local, contra: s.visitante } : { favor: s.visitante, contra: s.local }))
    const finalizado = estado === 'finalizado' && marcador !== null
    const estadoPartido = finalizado ? 'finalizado' : estado === 'no_jugado' ? 'cancelado' : 'pendiente_programacion'
    const columnas = [0, 1, 2, 3, 4].flatMap((i) => (finalizado ? [desdePropio[i]?.favor ?? null, desdePropio[i]?.contra ?? null] : [null, null]))
    await client.query(
      `update partidos set estado = $1, sets_favor = $2, sets_contra = $3,
              set1_favor = $4, set1_contra = $5, set2_favor = $6, set2_contra = $7,
              set3_favor = $8, set3_contra = $9, set4_favor = $10, set4_contra = $11,
              set5_favor = $12, set5_contra = $13
        where id = $14`,
      [
        estadoPartido,
        finalizado ? (propioEsLocal ? marcador.setsLocal : marcador.setsVisitante) : null,
        finalizado ? (propioEsLocal ? marcador.setsVisitante : marcador.setsLocal) : null,
        ...columnas,
        fila.partido_id,
      ]
    )
    await client.query('update eventos set estado = $1 where id = $2', [estado === 'no_jugado' ? 'cancelado' : 'pendiente', fila.evento_id])
  }
}

function errorIndiceUnico(error: unknown): boolean {
  return (error as { code?: string }).code === '23505'
}

const ERROR_REABRIR_ANULADO = 'Ese cruce o esa franja ya los ocupa otro partido. No se puede reabrir.'

/**
 * Cambio de estado sin marcador nuevo: empezar (pendiente → en curso), volver
 * a pendiente, corregir un finalizado (→ en curso) y reabrir un anulado. El
 * marcador se conserva al corregir y se borra al volver a pendiente.
 */
export async function cambiarEstadoPartido(
  client: PoolClient,
  partidoId: string,
  hacia: EstadoPartidoLiga,
  actor: Actor
): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (!puedeCambiarEstado(partido.estado, hacia, actor)) {
    return { ok: false, error: `No se puede pasar un partido ${partido.estado === 'finalizado' ? 'finalizado' : 'en ese estado'} a ese estado.` }
  }
  // «No jugado» solo por el no presentado, que decide el organizador (`marcarNoPresentado`).
  if (hacia === 'no_jugado') return { ok: false, error: 'Para anular un partido indica quién no se presentó.' }

  // Corregir un finalizado conserva el marcador anotado (salvo un 0-2 por incomparecencia, que deja de serlo); volver a pendiente lo borra.
  const conservar = hacia === 'en_curso' && !partido.ausenteId
  // Punto de guardado: si el índice único frena la reapertura, la transacción sigue utilizable.
  await client.query('savepoint cambio_estado')
  try {
    await escribirResultado(client, partido, {
      estado: hacia,
      sets: conservar ? partido.sets : [],
      marcador: conservar && partido.setsLocal !== null && partido.setsVisitante !== null ? { setsLocal: partido.setsLocal, setsVisitante: partido.setsVisitante } : null,
      ausenteId: null,
    })
  } catch (error) {
    if (errorIndiceUnico(error)) {
      await client.query('rollback to savepoint cambio_estado')
      return { ok: false, error: ERROR_REABRIR_ANULADO }
    }
    throw error
  }
  return { ok: true }
}

/** Anota los sets de un partido en curso (marcador provisional, sin exigir que esté terminado). */
export async function guardarMarcadorParcial(client: PoolClient, partidoId: string, setsEntrada: unknown): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Empieza el partido para anotar su marcador.' }
  const validacion = validarMarcadorParcial(partido.reglas, setsEntrada)
  if (!validacion.ok) return validacion
  // Un set sin terminar (10-8) todavía no cuenta en el marcador de sets.
  const cuenta = contarSets(validacion.sets.filter((set, i) => errorDeSet(partido.reglas, i, set) === null))
  await escribirResultado(client, partido, { estado: 'en_curso', sets: validacion.sets, marcador: cuenta, ausenteId: null })
  return { ok: true }
}

/** Finaliza un partido en curso con su marcador completo, validado con las reglas de la edición. */
export async function finalizarPartido(client: PoolClient, partidoId: string, setsEntrada: unknown): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Solo se puede finalizar un partido en curso.' }
  const validacion = validarMarcadorFinal(partido.reglas, setsEntrada)
  if (!validacion.ok) return validacion
  const sets = (setsEntrada as SetLiga[]).map((s) => ({ local: s.local, visitante: s.visitante }))
  await escribirResultado(client, partido, { estado: 'finalizado', sets, marcador: validacion.marcador, ausenteId: null })
  return { ok: true }
}

/**
 * No presentado (solo el organizador): `anular` deja el partido como no
 * jugado — no puntúa y el cruce y la franja quedan libres para otra jornada —
 * y `derrota` lo finaliza con 0-2 al ausente (25-0, 25-0).
 */
export async function marcarNoPresentado(
  client: PoolClient,
  partidoId: string,
  ausente: 'local' | 'visitante',
  decision: DecisionNoPresentado
): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'pendiente' && partido.estado !== 'en_curso') {
    return { ok: false, error: 'Solo se puede marcar un no presentado en un partido pendiente o en curso.' }
  }
  const ausenteId = ausente === 'local' ? partido.localId : partido.visitanteId
  if (decision === 'anular') {
    await escribirResultado(client, partido, { estado: 'no_jugado', sets: [], marcador: null, ausenteId })
    return { ok: true }
  }
  const sets = setsDeIncomparecencia(partido.reglas, ausente)
  const marcador = validarMarcadorFinal(partido.reglas, sets)
  if (!marcador.ok) return marcador
  await escribirResultado(client, partido, { estado: 'finalizado', sets, marcador: marcador.marcador, ausenteId })
  return { ok: true }
}

