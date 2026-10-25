import type { PoolClient } from 'pg'
import {
  puedeCambiarEstado,
  setsDeIncomparecencia,
  validarMarcadorFinal,
  validarMarcadorParcial,
  contarSets,
  validarFinalizarSet,
  avisoCambioPuntos,
  setsTerminados,
  tiemposMuertosDe,
  errorTiempoMuerto,
  AVISO_PUNTOS_IRREGULARES,
  type Actor,
  type DecisionNoPresentado,
  type EstadoPartidoLiga,
  type OrigenCambioPuntos,
  type SetLiga,
  type TipoAnotacionPuntos,
  type TiempoMuertoLiga,
} from './resultadoPartidoLiga'
import { NUMEROS_SET, type PartidoLigaVista, type Resultado, partidoEditable } from './partidosLigaVista'
import { enteroNoNegativo } from '@/lib/validacion'

/**
 * Resultados de los partidos de liga (feature #831). Los permisos
 * (`introducirResultadosLiga`; `gestionarDeportivo` para anular un no
 * presentado) los comprueba el llamante (Server Actions de
 * app/arbitro/actions.ts). Aquí vive el estado del partido y su marcador por
 * sets. La liga no escribe en `partidos`: el club lo recibe al sincronizar
 * (`LigaAdapter`, feature #833).
 */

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

/** Todas las columnas del acta (feature #876), para dejarlas a `null`. */
const COLUMNAS_ACTA = ['inicio_en', 'fin_en', 'arbitro_inicia_id', 'arbitro_finaliza_id', ...NUMEROS_SET.flatMap((n) => [`set${n}_inicio_en`, `set${n}_fin_en`])]

/** Borra el acta del partido: vuelve a pendiente o se anula, y no queda nada que contar. */
async function limpiarActa(client: PoolClient, partidoId: string): Promise<void> {
  await client.query(`update liga_partidos set ${COLUMNAS_ACTA.map((c) => `${c} = null`).join(', ')} where id = $1`, [partidoId])
  await client.query('delete from liga_partidos_puntos where partido_id = $1', [partidoId])
  await client.query('delete from liga_partidos_tiempos_muertos where partido_id = $1', [partidoId])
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
  await client.query('delete from liga_partidos_tiempos_muertos where partido_id = $1 and set_numero > $2', [partidoId, cantidad])
}

/** Marca la hora de fin de los `cantidad` primeros sets: el último (`forzarUltimo`) a la hora actual, los demás solo si no la tenían. */
async function cerrarSets(client: PoolClient, partidoId: string, cantidad: number, forzarUltimo: boolean): Promise<void> {
  const cambios = NUMEROS_SET.filter((n) => n <= cantidad).map((n) =>
    n === cantidad && forzarUltimo ? `set${n}_fin_en = now()` : `set${n}_fin_en = coalesce(set${n}_fin_en, now())`
  )
  if (cambios.length > 0) await client.query(`update liga_partidos set ${cambios.join(', ')} where id = $1`, [partidoId])
}

const ERROR_CORREGIR_FINALIZADO = 'El partido está finalizado: solo el administrador puede corregirlo.'

const ERROR_REABRIR_ANULADO ='Ese cruce o esa franja ya los ocupa otro partido. No se puede reabrir.'

/**
 * Cambio de estado sin marcador nuevo: empezar (pendiente → en curso), volver
 * a pendiente, corregir un finalizado (→ en curso, solo el administrador) y reabrir un anulado. El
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
    if (partido.estado === 'finalizado' && hacia === 'en_curso') return { ok: false, error: ERROR_CORREGIR_FINALIZADO }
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

/** Set (1 = primero) y equipo de un tiempo muerto que llegan del cliente, comprobados contra el partido en curso. */
function entradaTiempoMuerto(partido: PartidoLigaVista, setNumero: unknown, equipo: unknown): Resultado<TiempoMuertoLiga> {
  if (partido.estado !== 'en_curso') return { ok: false, error: 'Empieza el partido para anotar un tiempo muerto.' }
  if (equipo !== 'local' && equipo !== 'visitante') return { ok: false, error: 'Indica qué equipo pide el tiempo muerto.' }
  if (!enteroNoNegativo(setNumero) || setNumero < 1 || setNumero > partido.sets.length) {
    return { ok: false, error: 'Ese set todavía no se ha jugado.' }
  }
  return { ok: true, set: setNumero, equipo }
}

/**
 * Tiempo muerto (feature #1019): el equipo lo pide en un set del partido en
 * curso, sin pasar del máximo por set de la edición. Devuelve la lista al día.
 */
export async function marcarTiempoMuerto(
  client: PoolClient,
  partidoId: string,
  setNumero: unknown,
  equipo: unknown
): Promise<Resultado<{ tiemposMuertos: TiempoMuertoLiga[] }>> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  const entrada = entradaTiempoMuerto(partido, setNumero, equipo)
  if (!entrada.ok) return entrada
  const error = errorTiempoMuerto(partido.reglas.tiemposMuertosSet, tiemposMuertosDe(partido.tiemposMuertos, entrada.set, entrada.equipo))
  if (error) return { ok: false, error }
  await client.query('insert into liga_partidos_tiempos_muertos (partido_id, set_numero, equipo) values ($1, $2, $3)', [partido.id, entrada.set, entrada.equipo])
  return { ok: true, tiemposMuertos: [...partido.tiemposMuertos, { set: entrada.set, equipo: entrada.equipo }] }
}

/** Quita el último tiempo muerto del equipo en ese set (marcado por error): no queda en el acta. */
export async function quitarTiempoMuerto(
  client: PoolClient,
  partidoId: string,
  setNumero: unknown,
  equipo: unknown
): Promise<Resultado<{ tiemposMuertos: TiempoMuertoLiga[] }>> {
  const cargado = await partidoEditable(client, partidoId)
  if (!cargado.ok) return cargado
  const { partido } = cargado
  const entrada = entradaTiempoMuerto(partido, setNumero, equipo)
  if (!entrada.ok) return entrada
  const { rowCount } = await client.query(
    `delete from liga_partidos_tiempos_muertos
      where id = (select id from liga_partidos_tiempos_muertos
                   where partido_id = $1 and set_numero = $2 and equipo = $3
                   order by id desc limit 1)`,
    [partido.id, entrada.set, entrada.equipo]
  )
  if (!rowCount) return { ok: false, error: 'Ese equipo no ha pedido ningún tiempo muerto en este set.' }
  const restantes = [...partido.tiemposMuertos]
  restantes.splice(restantes.findLastIndex((t) => t.set === entrada.set && t.equipo === entrada.equipo), 1)
  return { ok: true, tiemposMuertos: restantes }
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
