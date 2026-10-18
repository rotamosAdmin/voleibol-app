'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada, errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { guardarOcupacionEvento, guardarOcupacionManual, type OcupacionPartido } from '@/lib/partidos/ocupacionPartido'
import { adaptadorObtieneActas } from '@/lib/competiciones/proveedores/construirAdaptador'
import { primerErrorTemporada } from '@/lib/temporadas/datosTemporada'
import {
  guardarOrganizadoresDeTemporada,
  obtenerCatalogoOrganizadores,
  obtenerPropuestaOrganizadores,
} from '@/lib/temporadas/organizadoresDeTemporada'
import type { OrganizadorCatalogo, OrganizadorSeleccionado } from '@/lib/temporadas/organizadoresTemporada'
import { validarResultadoManual, type DatosResultadoManual } from '@/lib/partidos/resultadoManual'

export type ResultadoTemporadas = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/** Error para el usuario que deshace la transacción (organizadores de la #750) y se devuelve tal cual. */
class ErrorValidacion extends Error {}

export type DatosPartido = {
  equipoId: string
  rival: string
  fechaHoraISO: string
  esLocal: boolean
  /** Feature #841: pabellón completo o algunas canchas; `null` si es de visitante. */
  ocupacion: OcupacionPartido | null
  lugar: string | null
  direccion: string | null
  jornada: string | null
  competicion: string | null
  entrenadorId: string | null
}

function validarDatosPartido(datos: DatosPartido): string | null {
  if (!datos.equipoId) return 'Selecciona el equipo.'
  if (!datos.rival.trim()) return 'Indica el rival.'
  if (!datos.fechaHoraISO) return 'Indica la fecha y hora del partido.'
  if (datos.esLocal && !datos.ocupacion?.pabellonId) return 'Selecciona el pabellón donde se juega.'
  if (datos.esLocal && datos.ocupacion?.canchaIds?.length === 0) return 'Selecciona al menos una cancha.'
  if (!datos.esLocal && !datos.lugar?.trim()) return 'Indica el lugar donde se juega.'
  return null
}

export type ConflictoHorarioPartido = { sesion_id: string | null; equipo_nombre: string; hora_texto: string; motivo: 'cancha' | 'equipo' }

/**
 * Comprobación de conflicto de cancha para un partido local (issue #348) —
 * mismo patrón que `comprobarConflictoHorarioPuntual`
 * (app/entrenador/puntual/actions.ts), pero para el alta/edición de
 * partidos: `comprobar_conflicto_horario()` ya cubre también `partidos`
 * (docs/DATABASE.md). Un partido de visitante no tiene cancha propia — el
 * llamante no debe invocar esto si `esLocal` es `false`. Devuelve
 * `sesion_id` (pese al nombre, la fila también puede venir de un partido —
 * ver el comentario de la función SQL) para que, al editar, el llamante
 * pueda descartar el propio partido de sus resultados.
 */
export async function comprobarConflictoHorarioPartido(
  canchaIds: string[],
  fechaHoraISO: string,
  duracionMinutos: number,
  equipoId: string
): Promise<{ ok: true; conflictos: ConflictoHorarioPartido[] } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      // Bugfix #652: expone equipos y horarios — solo para quien gestiona lo deportivo.
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      // Feature #841: un partido puede ocupar varias canchas (o el pabellón
      // entero): se comprueba cada una y se descartan los avisos repetidos.
      const vistos = new Set<string>()
      const conflictos: ConflictoHorarioPartido[] = []
      for (const canchaId of canchaIds) {
        const { rows } = await client.query<ConflictoHorarioPartido>(
          'select sesion_id, equipo_nombre, hora_texto, motivo from comprobar_conflicto_horario($1, $2, $3, $4)',
          [canchaId, fechaHoraISO, duracionMinutos, equipoId]
        )
        for (const fila of rows) {
          const clave = [fila.sesion_id, fila.equipo_nombre, fila.hora_texto, fila.motivo].join('|')
          if (vistos.has(clave)) continue
          vistos.add(clave)
          conflictos.push(fila)
        }
      }
      return conflictos
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, conflictos }
  } catch (error) {
    return { ok: false, error: 'No se ha podido comprobar disponibilidad: ' + (error as Error).message }
  }
}

/**
 * `temporadas.activa` tiene `DEFAULT true` (issue #248 — pensado solo para la
 * fila sembrada en la propia migración), así que toda alta nueva debe fijar
 * `activa = false` explícitamente: si no, violaría el índice único parcial
 * `temporadas_una_activa_por_club` en cuanto ya exista una temporada activa
 * (que siempre existe, issue #249).
 */
export async function crearTemporada(
  nombre: string,
  fechaInicio: string,
  fechaFin: string,
  organizadores: OrganizadorSeleccionado[] = []
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const { rows } = await client.query<{ id: string }>(
        'insert into temporadas (nombre, fecha_inicio, fecha_fin, activa) values ($1, $2, $3, false) returning id',
        [nombre.trim(), fechaInicio, fechaFin]
      )

      // Feature #750: los organizadores elegidos en el alta (propuestos desde la temporada más reciente).
      const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, rows[0].id, organizadores)
      if (errorOrganizadores) throw new ErrorValidacion(errorOrganizadores)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe una temporada con ese nombre. Elige uno distinto.'
          : error instanceof ErrorValidacion
            ? error.message
            : 'No se ha podido crear la temporada: ' + pgError.message,
    }
  }
}

/**
 * Catálogo de organizadores y propuesta para el alta de una temporada
 * (feature #750): los de la temporada más reciente, editables antes de
 * guardar. Se pide al abrir `ModalNuevaTemporada`.
 */
export async function obtenerOrganizadoresParaNuevaTemporada(): Promise<
  { ok: true; catalogo: OrganizadorCatalogo[]; propuesta: OrganizadorSeleccionado[] } | { ok: false; error: string }
> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const datos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      return { catalogo: await obtenerCatalogoOrganizadores(client), propuesta: await obtenerPropuestaOrganizadores(client) }
    }, usuarioId)

    if (!datos) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, ...datos }
  } catch (error) {
    return { ok: false, error: 'No se han podido cargar los organizadores: ' + (error as Error).message }
  }
}

/**
 * Feature #860: «Ofrece acta» de un organizador. Es del organizador, no de la
 * temporada. Solo se activa si su adaptador sabe obtener actas.
 */
export async function actualizarOfreceActaOrganizador(proveedorId: string, ofreceActa: boolean): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return ERROR_NO_ADMIN

      const { rows } = await client.query<{ adaptador: string }>('select adaptador from proveedores_competicion where id = $1', [proveedorId])
      if (!rows[0]) return 'El organizador no existe.'
      if (ofreceActa && !adaptadorObtieneActas(rows[0].adaptador)) return 'Este organizador no permite obtener actas.'

      await client.query('update proveedores_competicion set ofrece_acta = $1 where id = $2', [ofreceActa, proveedorId])
      return null
    }, usuarioId)

    return resultado ? { ok: false, error: resultado } : { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function actualizarTemporada(
  id: string,
  nombre: string,
  fechaInicio: string,
  fechaFin: string,
  organizadores?: OrganizadorSeleccionado[]
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerradaPorId(client, id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update temporadas set nombre = $1, fecha_inicio = $2, fecha_fin = $3 where id = $4',
        [nombre.trim(), fechaInicio, fechaFin, id]
      )

      // Feature #750: sin `organizadores`, se quedan como estaban.
      if (organizadores) {
        const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, id, organizadores)
        if (errorOrganizadores) throw new ErrorValidacion(errorOrganizadores)
      }
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe otra temporada con ese nombre. Elige uno distinto.'
          : error instanceof ErrorValidacion
            ? error.message
            : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

/**
 * Desactiva la temporada activa del club antes de activar la indicada — en
 * ese orden, dentro de la misma transacción — para no violar nunca el
 * índice único parcial `temporadas_una_activa_por_club` (issue #248). A
 * partir de aquí, `temporada_activa_id()` (issue #249) devuelve esta
 * temporada, así que los equipos que se creen desde ahora caen aquí por
 * defecto; los ya existentes no se tocan.
 */
export async function activarTemporada(id: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client): Promise<string | true> => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return ERROR_NO_ADMIN

      // Feature #749: una temporada cerrada no se puede activar (antes de
      // desactivar la actual, para no dejar el club sin temporada activa).
      const { rows } = await client.query<{ nombre: string; cerrada: boolean }>(
        'select nombre, cerrada from temporadas where id = $1',
        [id]
      )
      if (!rows[0]) return 'La temporada seleccionada no existe.'
      if (rows[0].cerrada) return `La temporada "${rows[0].nombre}" está cerrada: no se puede activar.`

      await client.query(
        `update temporadas set activa = false
          where activa = true and id <> $1
            and club_id = (select club_id from temporadas where id = $1)`,
        [id]
      )
      await client.query('update temporadas set activa = true where id = $1', [id])
      return true
    }, usuarioId)

    if (resultado !== true) return { ok: false, error: resultado }
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido activar la temporada: ' + pgError.message }
  }
}

/**
 * Cierre de temporada (issue #361, "histórico inmutable") — irreversible
 * desde la UI (a diferencia de `activarTemporada`, aquí no hay acción de
 * "reabrir"): a partir de aquí, `errorTemporadaCerrada`/`errorTemporadaCerradaPorId`
 * (`lib/db/comprobarTemporadaAbierta.ts`) bloquean cualquier alta/edición
 * sobre los equipos de esta temporada — y todo lo que cuelga de ellos
 * (horarios, partidos, competiciones) — desde cada punto de escritura que
 * los usa, no mediante RLS (mismo criterio que el resto de `lib/db/`).
 */
export async function cerrarTemporada(id: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      await client.query(
        'update temporadas set cerrada = true, cerrada_en = now(), cerrada_por = $1 where id = $2 and cerrada = false',
        [usuarioId, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido cerrar la temporada: ' + pgError.message }
  }
}

/**
 * Alta de partido (issue #346, Fase 5 del análisis #239) — mismo patrón que
 * `crear_entrenamiento_puntual()` pero resuelto en código, no en una función
 * SQL nueva: `insert eventos` + `insert partidos` en la misma transacción
 * (`partidos.evento_id` es `UNIQUE`, 1:1, docs/DATABASE.md). Sin detección de
 * conflictos de cancha (fuera de alcance de la #346 según el análisis #291 —
 * mejor encaje en #348, cuadrante). `pabellon_id` se deja sin fijar en
 * `eventos`, igual que `crear_entrenamiento_puntual()`: se deriva siempre de
 * `canchas.pabellon_id` al leer.
 */
export async function crearPartido(datos: DatosPartido): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const errorValidacion = validarDatosPartido(datos)
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      const { rows: eventoRows } = await client.query<{ id: string }>(
        `insert into eventos (tipo, equipo_id, fecha_hora, estado)
         values ('partido', $1, $2, 'pendiente')
         returning id`,
        [datos.equipoId, datos.fechaHoraISO]
      )
      const eventoId = eventoRows[0].id

      await client.query(
        `insert into partidos (evento_id, rival, entrenador_id, es_local, lugar, direccion, jornada, competicion, canchas_manual)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          eventoId,
          datos.rival.trim(),
          datos.entrenadorId,
          datos.esLocal,
          datos.esLocal ? null : datos.lugar!.trim(),
          datos.esLocal ? null : datos.direccion?.trim() || null,
          datos.jornada?.trim() || null,
          datos.competicion?.trim() || null,
          datos.esLocal,
        ]
      )
      await guardarOcupacionEvento(client, eventoId, datos.esLocal ? datos.ocupacion : null)
      // Feature #587: los triggers de partidos/eventos recalculan los solapes
      // de entrenador; aquí solo se recogen para avisar por email.
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido crear el partido: ' + pgError.message }
  }
}

/** Edición de cualquiera de los campos de alta de un partido (issue #346) — el cambio de estado va aparte, ver `cambiarEstadoPartido`. */
export async function actualizarPartido(partidoId: string, datos: DatosPartido): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const errorValidacion = validarDatosPartido(datos)
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const { rows: partidoRows } = await client.query<{ evento_id: string; equipo_id: string }>(
        `select p.evento_id, e.equipo_id
           from partidos p
           join eventos e on e.id = p.evento_id
          where p.id = $1`,
        [partidoId]
      )
      if (partidoRows.length === 0) return null
      const { evento_id: eventoId, equipo_id: equipoActualId } = partidoRows[0]

      const errorTemporada =
        (await errorTemporadaCerrada(client, equipoActualId)) ?? (await errorTemporadaCerrada(client, datos.equipoId))
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query('update eventos set equipo_id = $1, fecha_hora = $2 where id = $3', [datos.equipoId, datos.fechaHoraISO, eventoId])

      await client.query(
        `update partidos
            set rival = $1, entrenador_id = $2, es_local = $3, lugar = $4, direccion = $5, jornada = $6, competicion = $7
          where id = $8`,
        [
          datos.rival.trim(),
          datos.entrenadorId,
          datos.esLocal,
          datos.esLocal ? null : datos.lugar!.trim(),
          datos.esLocal ? null : datos.direccion?.trim() || null,
          datos.jornada?.trim() || null,
          datos.competicion?.trim() || null,
          partidoId,
        ]
      )
      await guardarOcupacionManual(client, partidoId, eventoId, datos.esLocal ? datos.ocupacion : null)
      // Feature #587: los triggers de partidos/eventos recalculan los solapes
      // de entrenador; aquí solo se recogen para avisar por email.
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido guardar el partido: ' + pgError.message }
  }
}

/**
 * Cambio de estado de un partido (issue #346), incluida la gestión de
 * aplazamiento (`solicitud_aplazamiento`/`aplazado`) y `cancelado` —
 * catálogo cerrado por `partidos_estado_check` en docs/schema.sql. No toca
 * `eventos.estado`: es un ciclo de vida propio, distinto del de calendario,
 * mismo criterio que `sesiones.estado` frente a `eventos.estado`
 * (docs/DATABASE.md).
 */
export async function cambiarEstadoPartido(partidoId: string, nuevoEstado: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const { rows: partidoRows } = await client.query<{ equipo_id: string }>(
        `select e.equipo_id
           from partidos p
           join eventos e on e.id = p.evento_id
          where p.id = $1`,
        [partidoId]
      )
      if (partidoRows.length === 0) return null

      const errorTemporada = await errorTemporadaCerrada(client, partidoRows[0].equipo_id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query('update partidos set estado = $1 where id = $2', [nuevoEstado, partidoId])
      // Feature #587: los triggers de partidos/eventos recalculan los solapes
      // de entrenador; aquí solo se recogen para avisar por email.
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido cambiar el estado: ' + pgError.message }
  }
}

/**
 * Feature #799: resultado puesto a mano desde «Gestionar partido» — sets
 * obligatorios y parciales opcionales (`validarResultadoManual`, con los
 * sets por partido de la competición). Deja el partido `finalizado`. En un
 * partido sincronizado lo marca como `resultado_manual`: la sincronización
 * lo respeta hasta que la federación publique el suyo, y su clasificación
 * lleva asterisco mientras tanto.
 */
export async function guardarResultadoPartido(partidoId: string, datos: DatosResultadoManual): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const { rows } = await client.query<{ equipo_id: string; empezado: boolean; sets_por_partido: number | null }>(
        `select e.equipo_id, e.fecha_hora <= now() as empezado, c.sets_por_partido
           from partidos p
           join eventos e on e.id = p.evento_id
           left join competiciones c on c.id = p.competicion_id
          where p.id = $1`,
        [partidoId]
      )
      const partido = rows[0]
      if (!partido) return null

      const errorTemporada = await errorTemporadaCerrada(client, partido.equipo_id)
      if (errorTemporada) throw new ErrorValidacion(errorTemporada)
      if (!partido.empezado) throw new ErrorValidacion('El partido todavía no ha empezado.')
      const errorResultado = validarResultadoManual(datos, partido.sets_por_partido)
      if (errorResultado) throw new ErrorValidacion(errorResultado)

      const set = (i: number) => datos.parciales[i] ?? { favor: null, contra: null }
      await client.query(
        `update partidos set
           estado = 'finalizado', resultado_manual = (origen = 'sincronizado'),
           sets_favor = $1, sets_contra = $2,
           set1_favor = $3, set1_contra = $4, set2_favor = $5, set2_contra = $6,
           set3_favor = $7, set3_contra = $8, set4_favor = $9, set4_contra = $10,
           set5_favor = $11, set5_contra = $12
         where id = $13`,
        [
          datos.setsFavor,
          datos.setsContra,
          ...[0, 1, 2, 3, 4].flatMap((i) => [set(i).favor, set(i).contra]),
          partidoId,
        ]
      )
      // Feature #587: el cambio de estado recalcula los solapes de entrenador.
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    if (error instanceof ErrorValidacion) return { ok: false, error: error.message }
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido guardar el resultado: ' + pgError.message }
  }
}

/**
 * Feature #799: «Quitar resultado» — borra el marcador, quita la marca de
 * resultado manual y devuelve el partido a `confirmado`, a la espera del
 * resultado de la federación o de uno nuevo.
 */
export async function quitarResultadoPartido(partidoId: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const { rows } = await client.query<{ equipo_id: string }>(
        `select e.equipo_id from partidos p join eventos e on e.id = p.evento_id where p.id = $1`,
        [partidoId]
      )
      if (rows.length === 0) return null

      const errorTemporada = await errorTemporadaCerrada(client, rows[0].equipo_id)
      if (errorTemporada) throw new ErrorValidacion(errorTemporada)

      await client.query(
        `update partidos set
           estado = 'confirmado', resultado_manual = false,
           sets_favor = null, sets_contra = null,
           set1_favor = null, set1_contra = null, set2_favor = null, set2_contra = null,
           set3_favor = null, set3_contra = null, set4_favor = null, set4_contra = null,
           set5_favor = null, set5_contra = null
         where id = $1`,
        [partidoId]
      )
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    if (error instanceof ErrorValidacion) return { ok: false, error: error.message }
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido quitar el resultado: ' + pgError.message }
  }
}
