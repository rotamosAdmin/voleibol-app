import type { PoolClient } from 'pg'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { SQL_PARTIDO_ASIGNADO_AL_USUARIO } from './arbitrosLigaDb'
import {
  puedeCambiarEstado,
  setsDeIncomparecencia,
  validarMarcadorFinal,
  validarMarcadorParcial,
  contarSets,
  errorDeSet,
  validarFinalizarSet,
  avisoCambioPuntos,
  setsTerminados,
  AVISO_PUNTOS_IRREGULARES,
  type Actor,
  type DecisionNoPresentado,
  type EstadoPartidoLiga,
  type OrigenCambioPuntos,
  type SetLiga,
  type TipoAnotacionPuntos,
} from './resultadoPartidoLiga'

/**
 * Resultados de los partidos de liga (feature #831). Los permisos
 * (`introducirResultadosLiga`; `gestionarDeportivo` para anular un no
 * presentado) los comprueba el llamante (Server Actions de
 * app/arbitro/actions.ts). Aquí vive el estado del partido y su marcador por
 * sets. La liga no escribe en `partidos`: el club lo recibe al sincronizar
 * (`LigaAdapter`, feature #833).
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
         case when pl.equipo_id is not null then cl.escudo_url else lcl.escudo_url end as local_escudo_url,
         case when pv.equipo_id is not null then cv.escudo_url else lcv.escudo_url end as visitante_escudo_url,
         lpa.estado, lpa.sets_local, lpa.sets_visitante, lpa.ausente_id, lpa.inicio_en, lpa.fin_en, ${COLUMNAS_SETS},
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
    join liga_clubes lcl on lcl.id = pl.liga_club_id
    left join clubes cl on cl.id = pl.club_id
    join liga_participantes pv on pv.id = lpa.visitante_id
    left join equipos ev on ev.id = pv.equipo_id
    join liga_clubes lcv on lcv.id = pv.liga_club_id
    left join clubes cv on cv.id = pv.club_id`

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
    },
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

/** Escribe estado, marcador y ausente de un partido de liga. El club lo recibe al sincronizar con `LigaAdapter`. */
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
}

function errorIndiceUnico(error: unknown): boolean {
  return (error as { code?: string }).code === '23505'
}

/** Persona del usuario de la sesión (quien arbitra), `null` si su usuario no tiene persona. */
const PERSONA_ACTUAL = '(select u.persona_id from usuarios u where u.id = app_current_user_id())'

const NUMEROS_SET = [1, 2, 3, 4, 5] as const

/** Todas las columnas del acta (feature #876), para dejarlas a `null`. */
const COLUMNAS_ACTA = ['inicio_en', 'fin_en', 'arbitro_inicia_id', 'arbitro_finaliza_id', ...NUMEROS_SET.flatMap((n) => [`set${n}_inicio_en`, `set${n}_fin_en`])]

/** Borra el acta del partido: vuelve a pendiente o se anula, y no queda nada que contar. */
async function limpiarActa(client: PoolClient, partidoId: string): Promise<void> {
  await client.query(`update liga_partidos set ${COLUMNAS_ACTA.map((c) => `${c} = null`).join(', ')} where id = $1`, [partidoId])
  await client.query('delete from liga_partidos_puntos where partido_id = $1', [partidoId])
}

/**
 * Evolución de los puntos en el acta (feature #876): compara los sets de
 * antes con los de después y anota cada set que cambió. Un paso de ±1 en un
 * equipo hecho con el + o el − (`origen = 'paso'`) es un `punto` (o la
 * `correccion` de uno); cualquier otro cambio son puntos escritos a mano
 * (`manual`), y varios manuales seguidos en un set quedan en uno solo, con el
 * último valor. Sin anotaciones, el acta solo refleja el contaje final.
 */
async function registrarCambioPuntos(
  client: PoolClient,
  partidoId: string,
  antes: readonly SetLiga[],
  despues: readonly SetLiga[],
  origen: OrigenCambioPuntos
): Promise<void> {
  for (const [i, set] of despues.entries()) {
    const previo = antes[i] ?? { local: 0, visitante: 0 }
    const dLocal = set.local - previo.local
    const dVisitante = set.visitante - previo.visitante
    if (dLocal === 0 && dVisitante === 0) continue
    const esPaso = origen === 'paso' && ((Math.abs(dLocal) === 1 && dVisitante === 0) || (dLocal === 0 && Math.abs(dVisitante) === 1))
    const tipo: TipoAnotacionPuntos = esPaso ? (dLocal + dVisitante > 0 ? 'punto' : 'correccion') : 'manual'
    if (tipo === 'manual') {
      const { rowCount } = await client.query(
        `update liga_partidos_puntos set puntos_local = $3, puntos_visitante = $4, creado_en = now()
          where tipo = 'manual'
            and id = (select id from liga_partidos_puntos where partido_id = $1 and set_numero = $2 order by id desc limit 1)`,
        [partidoId, i + 1, set.local, set.visitante]
      )
      if (rowCount) continue
    }
    await client.query(
      'insert into liga_partidos_puntos (partido_id, set_numero, tipo, puntos_local, puntos_visitante) values ($1, $2, $3, $4, $5)',
      [partidoId, i + 1, tipo, set.local, set.visitante]
    )
  }
}

/**
 * Horas de los sets (feature #876): los `cantidad` primeros están abiertos
 * (conservan su hora de inicio o toman la actual) y los demás no existen
 * todavía, sin horas. Las pone el servidor, nunca el cliente.
 */
async function abrirSets(client: PoolClient, partidoId: string, cantidad: number): Promise<void> {
  const cambios = NUMEROS_SET.map((n) =>
    n <= cantidad ? `set${n}_inicio_en = coalesce(set${n}_inicio_en, now())` : `set${n}_inicio_en = null, set${n}_fin_en = null`
  )
  await client.query(`update liga_partidos set ${cambios.join(', ')} where id = $1`, [partidoId])
  await client.query('delete from liga_partidos_puntos where partido_id = $1 and set_numero > $2', [partidoId, cantidad])
}

/** Marca la hora de fin de los `cantidad` primeros sets: el último (`forzarUltimo`) a la hora actual, los demás solo si no la tenían. */
async function cerrarSets(client: PoolClient, partidoId: string, cantidad: number, forzarUltimo: boolean): Promise<void> {
  const cambios = NUMEROS_SET.filter((n) => n <= cantidad).map((n) =>
    n === cantidad && forzarUltimo ? `set${n}_fin_en = now()` : `set${n}_fin_en = coalesce(set${n}_fin_en, now())`
  )
  if (cambios.length > 0) await client.query(`update liga_partidos set ${cambios.join(', ')} where id = $1`, [partidoId])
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
  const conservar = hacia === 'en_curso' && !partido.ausenteId && partido.sets.length > 0
  // Empezar el partido (o reabrirlo sin marcador que conservar) abre el set 1 a 0-0.
  const abreSet1 = hacia === 'en_curso' && !conservar
  // Punto de guardado: si el índice único frena la reapertura, la transacción sigue utilizable.
  await client.query('savepoint cambio_estado')
  try {
    await escribirResultado(client, partido, {
      estado: hacia,
      sets: conservar ? partido.sets : abreSet1 ? [{ local: 0, visitante: 0 }] : [],
      marcador:
        conservar && partido.setsLocal !== null && partido.setsVisitante !== null
          ? { setsLocal: partido.setsLocal, setsVisitante: partido.setsVisitante }
          : abreSet1
            ? { setsLocal: 0, setsVisitante: 0 }
            : null,
      ausenteId: null,
    })
  } catch (error) {
    if (errorIndiceUnico(error)) {
      await client.query('rollback to savepoint cambio_estado')
      return { ok: false, error: ERROR_REABRIR_ANULADO }
    }
    throw error
  }

  // Acta (feature #876): quién y cuándo empieza, y la corrección de un finalizado.
  if (hacia === 'pendiente') {
    await limpiarActa(client, partido.id)
  } else if (hacia === 'en_curso') {
    if (abreSet1) await limpiarActa(client, partido.id)
    await client.query(
      `update liga_partidos set inicio_en = coalesce(inicio_en, now()), arbitro_inicia_id = coalesce(arbitro_inicia_id, ${PERSONA_ACTUAL}),
              fin_en = null, arbitro_finaliza_id = null
        where id = $1`,
      [partido.id]
    )
    await abrirSets(client, partido.id, conservar ? partido.sets.length : 1)
    if (conservar) {
      // El último set vuelve a estar en juego: su hora de fin se pone al terminarlo otra vez.
      await client.query(`update liga_partidos set set${partido.sets.length}_fin_en = null where id = $1`, [partido.id])
    }
    if (partido.estado === 'finalizado') {
      await client.query(`insert into liga_partidos_correcciones (partido_id, persona_id) values ($1, ${PERSONA_ACTUAL})`, [partido.id])
    }
  }
  return { ok: true }
}

/** Anota los sets de un partido en curso (marcador provisional, sin exigir que esté terminado). */
export async function guardarMarcadorParcial(
  client: PoolClient,
  partidoId: string,
  setsEntrada: unknown,
  origen: OrigenCambioPuntos = 'manual',
  aceptaIrregular = false
): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Empieza el partido para anotar su marcador.' }
  const validacion = validarMarcadorParcial(partido.reglas, setsEntrada)
  if (!validacion.ok) return validacion
  // Puntos irregulares (27-20 en un set a 25): solo con el aviso aceptado, que el cliente confirma y el servidor exige.
  if (!aceptaIrregular) {
    for (const [i, set] of validacion.sets.entries()) {
      const antes = partido.sets[i] ?? { local: 0, visitante: 0 }
      if (antes.local === set.local && antes.visitante === set.visitante) continue
      const aviso = avisoCambioPuntos(partido.reglas, i, antes, set, origen)
      if (aviso) return { ok: false, error: `${aviso} ${AVISO_PUNTOS_IRREGULARES}` }
    }
  }
  // Un set sin terminar (10-8) todavía no cuenta en el marcador de sets.
  const cuenta = contarSets(setsTerminados(partido.reglas, validacion.sets))
  await escribirResultado(client, partido, { estado: 'en_curso', sets: validacion.sets, marcador: cuenta, ausenteId: null })
  await abrirSets(client, partido.id, validacion.sets.length)
  await registrarCambioPuntos(client, partido.id, partido.sets, validacion.sets, origen)
  return { ok: true }
}

/**
 * «Finalizar set» (feature #876): valida los sets anotados con las reglas de
 * la edición, cierra el último con su hora de fin y, si todavía no hay
 * ganador, abre el siguiente a 0-0. Con ganador no abre otro: el árbitro
 * termina el partido (`finalizarPartido`).
 */
export async function finalizarSet(
  client: PoolClient,
  partidoId: string,
  setsEntrada: unknown,
  aceptaIrregular = false
): Promise<Resultado<{ decidido: boolean }>> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Empieza el partido para finalizar un set.' }
  const validacion = validarFinalizarSet(partido.reglas, setsEntrada, aceptaIrregular)
  if (!validacion.ok) return validacion
  const terminados = (setsEntrada as SetLiga[]).map((s) => ({ local: s.local, visitante: s.visitante }))
  const sets = validacion.decidido ? terminados : [...terminados, { local: 0, visitante: 0 }]
  if (sets.length > partido.reglas.setsPartido) return { ok: false, error: `Un partido tiene como mucho ${partido.reglas.setsPartido} sets.` }
  await escribirResultado(client, partido, { estado: 'en_curso', sets, marcador: contarSets(terminados), ausenteId: null })
  await abrirSets(client, partido.id, sets.length)
  await registrarCambioPuntos(client, partido.id, partido.sets, terminados, 'manual')
  await cerrarSets(client, partido.id, terminados.length, true)
  return { ok: true, decidido: validacion.decidido }
}

/** Finaliza un partido en curso con su marcador completo, validado con las reglas de la edición. */
export async function finalizarPartido(client: PoolClient, partidoId: string, setsEntrada: unknown, aceptaIrregular = false): Promise<Resultado> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Solo se puede finalizar un partido en curso.' }
  const validacion = validarMarcadorFinal(partido.reglas, setsEntrada, aceptaIrregular)
  if (!validacion.ok) return validacion
  const sets = (setsEntrada as SetLiga[]).map((s) => ({ local: s.local, visitante: s.visitante }))
  await escribirResultado(client, partido, { estado: 'finalizado', sets, marcador: validacion.marcador, ausenteId: null })
  // Acta (feature #876): hora de fin y, si no es quien lo empezó, quién lo finaliza.
  await abrirSets(client, partido.id, sets.length)
  await registrarCambioPuntos(client, partido.id, partido.sets, sets, 'manual')
  await cerrarSets(client, partido.id, sets.length, false)
  await client.query(
    `update liga_partidos set inicio_en = coalesce(inicio_en, now()), fin_en = now(),
            arbitro_finaliza_id = case when ${PERSONA_ACTUAL} is distinct from arbitro_inicia_id then ${PERSONA_ACTUAL} end
      where id = $1`,
    [partido.id]
  )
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
    await limpiarActa(client, partido.id)
    return { ok: true }
  }
  const sets = setsDeIncomparecencia(partido.reglas, ausente)
  const marcador = validarMarcadorFinal(partido.reglas, sets)
  if (!marcador.ok) return marcador
  await escribirResultado(client, partido, { estado: 'finalizado', sets, marcador: marcador.marcador, ausenteId })
  // Un 0-2 por incomparecencia no se jugó: sin horas ni árbitros en el acta, solo quién no se presentó.
  await limpiarActa(client, partido.id)
  return { ok: true }
}

/** Acta de un partido (feature #876): quién lo arbitró, las horas, los sets y las correcciones. */
export type ActaPartidoLiga = {
  inicioEn: string | null
  finEn: string | null
  /** Nombre de quien lo empezó. */
  arbitroInicia: string | null
  /** Nombre de quien lo finalizó, solo si no es quien lo empezó. */
  arbitroFinaliza: string | null
  sets: {
    local: number
    visitante: number
    inicioEn: string | null
    finEn: string | null
    /**
     * Cómo se fueron sumando los puntos (marcador tras cada anotación), solo
     * si se anotaron con el + y el −; vacío si solo se escribió el contaje final.
     */
    puntos: { tipo: TipoAnotacionPuntos; local: number; visitante: number; en: string; irregular: boolean }[]
    /**
     * Puntos irregulares aceptados por el árbitro (feature #876): el set
     * terminó incumpliendo las reglas de la edición (22-20 en un set a 25) o
     * alguna anotación no se puede dar jugando (27-20, un punto tras terminar).
     */
    irregular: boolean
  }[]
  /** Nombre (`null` si la persona ya no existe) y hora de cada corrección posterior a la finalización, de la más antigua a la más reciente. */
  correcciones: { nombre: string | null; en: string }[]
}

type FilaActa = { inicio_en: Date | string | null; fin_en: Date | string | null; arbitro_inicia: string | null; arbitro_finaliza: string | null } & Record<
  `set${1 | 2 | 3 | 4 | 5}_${'local' | 'visitante' | 'inicio_en' | 'fin_en'}`,
  number | Date | string | null
>

/** Instante de una columna `timestamptz` (según el parser del pool llega como `Date` o como texto) en ISO, o `null`. */
function iso(valor: Date | string | number | null): string | null {
  return typeof valor === 'number' || valor === null ? null : new Date(valor).toISOString()
}

/** Acta de un partido de liga por id, o `null` si no existe. El permiso lo comprueba el llamante. */
export async function obtenerActaPartido(client: PoolClient, partidoId: string): Promise<ActaPartidoLiga | null> {
  const encontrado = await obtenerPartido(client, partidoId)
  if (!encontrado) return null
  const reglas = encontrado.vista.reglas
  const columnasSet = NUMEROS_SET.flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`, `lpa.set${n}_inicio_en`, `lpa.set${n}_fin_en`]).join(', ')
  const { rows } = await client.query<FilaActa>(
    `select lpa.inicio_en, lpa.fin_en, pi.nombre as arbitro_inicia, pf.nombre as arbitro_finaliza, ${columnasSet}
       from liga_partidos lpa
       left join personas pi on pi.id = lpa.arbitro_inicia_id
       left join personas pf on pf.id = lpa.arbitro_finaliza_id
      where lpa.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  if (!fila) return null
  const sets: ActaPartidoLiga['sets'] = []
  for (const n of NUMEROS_SET) {
    const local = fila[`set${n}_local`]
    const visitante = fila[`set${n}_visitante`]
    if (typeof local !== 'number' || typeof visitante !== 'number') break
    const finEn = iso(fila[`set${n}_fin_en`])
    // Un set sin hora de fin sigue en juego: un 10-8 no es irregular, está sin terminar.
    sets.push({ local, visitante, inicioEn: iso(fila[`set${n}_inicio_en`]), finEn, puntos: [], irregular: finEn !== null && errorDeSet(reglas, n - 1, { local, visitante }) !== null })
  }
  const { rows: anotaciones } = await client.query<{ set_numero: number; tipo: TipoAnotacionPuntos; puntos_local: number; puntos_visitante: number; creado_en: Date | string }>(
    'select set_numero, tipo, puntos_local, puntos_visitante, creado_en from liga_partidos_puntos where partido_id = $1 order by set_numero, id',
    [partidoId]
  )
  for (const a of anotaciones) {
    const set = sets[a.set_numero - 1]
    if (!set) continue
    const previa = set.puntos.at(-1) ?? { local: 0, visitante: 0 }
    const irregular =
      avisoCambioPuntos(reglas, a.set_numero - 1, previa, { local: a.puntos_local, visitante: a.puntos_visitante }, a.tipo === 'manual' ? 'manual' : 'paso') !== null
    set.puntos.push({ tipo: a.tipo, local: a.puntos_local, visitante: a.puntos_visitante, en: new Date(a.creado_en).toISOString(), irregular })
  }
  // Irregular es cómo queda el set, no cómo pasó por él: si se corrigió y la última anotación es regular, deja de estarlo.
  for (const set of sets) {
    if (!set.irregular && set.puntos.at(-1)?.irregular) set.irregular = true
    if (!set.irregular) for (const p of set.puntos) p.irregular = false
  }
  // Un set solo escrito a mano no tiene evolución que contar: el acta refleja su contaje final.
  for (const set of sets) {
    if (!set.puntos.some((p) => p.tipo !== 'manual')) set.puntos = []
  }
  const { rows: correcciones } = await client.query<{ nombre: string | null; creada_en: Date | string }>(
    `select p.nombre, c.creada_en
       from liga_partidos_correcciones c
       left join personas p on p.id = c.persona_id
      where c.partido_id = $1
      order by c.creada_en`,
    [partidoId]
  )
  return {
    inicioEn: iso(fila.inicio_en),
    finEn: iso(fila.fin_en),
    arbitroInicia: fila.arbitro_inicia,
    arbitroFinaliza: fila.arbitro_finaliza,
    sets,
    correcciones: correcciones.map((c) => ({ nombre: c.nombre, en: new Date(c.creada_en).toISOString() })),
  }
}

