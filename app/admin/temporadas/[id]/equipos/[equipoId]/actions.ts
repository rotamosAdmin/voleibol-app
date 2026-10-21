'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import {
  fusionarHorarios,
  actualizarFusionHorario,
  sincronizarEntrenadorFusion,
  dividirFusionHorario,
  propagarEntrenadorASesionesFuturas,
} from '@/lib/db/fusionHorarios'
import { actualizarComparticionHorario } from '@/lib/db/comparticionHorarios'
import { errorCanchaNoDisponible } from '@/lib/db/comprobarDisponibilidadCancha'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { errorVigenciaHorario } from '@/lib/vigenciaHorario'
import { asignarCapitania, darDeAltaEnEquipo, reemplazarPosicionesDeportista } from '@/lib/db/equipoDeportistas'
import { esCapitania, type Capitania } from '@/lib/capitaniaEquipo'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

/** Resuelve el `equipo_id` de un horario planificado, para comprobar su temporada antes de escribir (issue #361). */
async function equipoDeHorario(client: PoolClient, horarioId: string): Promise<string | null> {
  const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from horarios_planificados where id = $1', [horarioId])
  return rows[0]?.equipo_id ?? null
}

/** Resuelve el `equipo_id` de una fila de `equipo_deportistas`, para comprobar su temporada antes de escribir (issue #361). */
async function equipoDeEquipoDeportista(client: PoolClient, equipoDeportistaId: string): Promise<string | null> {
  const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from equipo_deportistas where id = $1', [equipoDeportistaId])
  return rows[0]?.equipo_id ?? null
}

export type ResultadoEquipoFicha = { ok: true } | { ok: false; error: string }

/** Feature #75: valida la vigencia de un horario contra el final de la temporada de su equipo. */
async function errorVigenciaDeEquipo(client: PoolClient, equipoId: string, desde: string, hasta: string): Promise<string | null> {
  const { rows } = await client.query<{ fecha_fin: string }>(
    `select t.fecha_fin::text as fecha_fin
       from temporadas t
       join equipos e on e.temporada_id = t.id
      where e.id = $1`,
    [equipoId]
  )
  return errorVigenciaHorario(desde, hasta, rows[0]?.fecha_fin)
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

async function avisarIncidenciasResueltas(incidenciasResueltas: { incidencia_id: string }[]) {
  for (const fila of incidenciasResueltas) {
    enSegundoPlano('notificarConflictoResuelto', () => notificarConflictoResuelto(fila.incidencia_id))
  }
}

export async function actualizarEntrenadoresEquipo(
  equipoId: string,
  principal: string,
  segundo: string
): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      // Feature #587: cambiar el principal mueve sus partidos futuros sin
      // reasignar al nuevo (trigger en equipos), lo que puede abrir o
      // resolver solapes de partidos — se recogen para avisar por email.
      await client.query(
        'update equipos set entrenador_principal_id = $1, entrenador_secundario_id = $2 where id = $3',
        [principal || null, segundo || null, equipoId]
      )
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function borrarEntrenamientoPuntual(sesionId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // borrar_entrenamiento_puntual() es SECURITY DEFINER y ya comprueba
    // es_admin() internamente (raise exception si no) — basta con
    // invocarla dentro de la misma transacción que fija app.current_user_id,
    // sin duplicar el chequeo aquí (techdebt #152).
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const { rows: sesionRows } = await client.query<{ equipo_id: string }>(
        `select e.equipo_id
           from sesiones s
           join eventos e on e.id = s.evento_id
          where s.id = $1`,
        [sesionId]
      )
      if (sesionRows[0]) {
        const errorTemporada = await errorTemporadaCerrada(client, sesionRows[0].equipo_id)
        if (errorTemporada) throw new Error(errorTemporada)
      }

      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from borrar_entrenamiento_puntual($1)',
        [sesionId]
      )
      return rows
    }, usuarioId)

    // Si alguna otra sesión de la misma cancha tenía un aviso de conflicto
    // precisamente contra esta, la RPC ya lo ha resuelto — avisa por email de
    // que ya no hay conflicto, igual que al cancelar o borrar un horario. Ya
    // en el servidor, se llama directamente a notificarConflictoResuelto() en
    // vez de hacer fetch a /api/notificar-conflicto-resuelto.
    await avisarIncidenciasResueltas(incidenciasResueltas)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido borrar: ' + (error as Error).message }
  }
}

export type HorarioExistente = {
  id: string
  // Feature #827: para reconocer un horario de otro equipo con el que se
  // puede compartir entrenamiento (`parejaCompartible`).
  equipo_id: string
  compartido_con_id: string | null
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number | null
  vigente_desde: string
  vigente_hasta: string | null
  equipos: { nombre: string } | null
  // 'cancha': mismo pabellón/cancha que el horario que se está guardando
  // (bloquea, comportamiento preexistente). 'equipo': mismo equipo en OTRA
  // cancha (issue #164) — no bloquea, solo avisa.
  motivo: 'cancha' | 'equipo'
  // Issue #261: entrenador habitual de este horario candidato — necesario
  // para detectar si, al fusionar (issue #259), hace falta resolver un
  // entrenador único con ModalEntrenadorFusion.
  entrenador_habitual_id: string | null
}

export async function comprobarSolapamientoHorarios(
  canchaId: string,
  diaSemana: number,
  horarioIdExcluir?: string,
  equipoId?: string
): Promise<{ ok: true; existentes: HorarioExistente[] } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const existentes = await conTransaccion(async (client) => {
      // Bugfix #652: expone equipos y horarios — solo para quien gestiona lo deportivo.
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      const dias = [(diaSemana + 6) % 7, diaSemana, (diaSemana + 1) % 7]
      const parametros: unknown[] = [canchaId, dias, equipoId ?? null]
      let filtroExcluir = ''
      if (horarioIdExcluir) {
        parametros.push(horarioIdExcluir)
        filtroExcluir = 'and hr.id <> $4'
      }

      const { rows } = await client.query<{
        id: string
        equipo_id: string
        compartido_con_id: string | null
        dia_semana: number
        hora_inicio: string
        duracion_minutos: number | null
        vigente_desde: string
        vigente_hasta: string | null
        equipo_nombre: string | null
        motivo: 'cancha' | 'equipo'
        entrenador_habitual_id: string | null
      }>(
        `select hr.id, hr.equipo_id, hr.compartido_con_id, hr.dia_semana, hr.hora_inicio, hr.duracion_minutos, hr.vigente_desde, hr.vigente_hasta,
                eq.nombre as equipo_nombre, hr.entrenador_habitual_id,
                case when hr.cancha_id = $1 then 'cancha' else 'equipo' end as motivo
           from horarios_planificados hr
           left join equipos eq on eq.id = hr.equipo_id
          where hr.dia_semana = any($2::int[])
            and (hr.cancha_id = $1 or ($3::uuid is not null and hr.equipo_id = $3 and hr.cancha_id <> $1))
            ${filtroExcluir}`,
        parametros
      )

      return rows.map((fila) => ({
        id: fila.id,
        equipo_id: fila.equipo_id,
        compartido_con_id: fila.compartido_con_id,
        dia_semana: fila.dia_semana,
        hora_inicio: fila.hora_inicio,
        duracion_minutos: fila.duracion_minutos,
        vigente_desde: fila.vigente_desde,
        vigente_hasta: fila.vigente_hasta,
        equipos: fila.equipo_nombre !== null ? { nombre: fila.equipo_nombre } : null,
        motivo: fila.motivo,
        entrenador_habitual_id: fila.entrenador_habitual_id,
      }))
    }, usuarioId)

    if (!existentes) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, existentes }
  } catch (error) {
    return { ok: false, error: 'No se ha podido comprobar disponibilidad: ' + (error as Error).message }
  }
}

export async function crearHorarioEquipo(datos: {
  equipoId: string
  canchaId: string
  diaSemana: number
  horaInicio: string
  duracionMinutos: number
  entrenadorId: string
  // Feature #75: vigencia del horario (YYYY-MM-DD); la fecha de fin es obligatoria.
  vigenteDesde: string
  vigenteHasta: string
  // Issue #259: id del horario planificado (mismo equipo, otra cancha del
  // mismo pabellón) con el que este se fusiona en un único entrenamiento.
  fusionarConId?: string | null
  // Feature #827: id del horario de otro equipo (misma cancha y franja) con
  // el que este comparte entrenamiento.
  compartirConId?: string | null
}): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      const errorVigencia = await errorVigenciaDeEquipo(client, datos.equipoId, datos.vigenteDesde, datos.vigenteHasta)
      if (errorVigencia) throw new Error(errorVigencia)

      const errorDisponibilidad = await errorCanchaNoDisponible(client, datos.canchaId)
      if (errorDisponibilidad) return { esAdmin: true as const, errorDisponibilidad }

      const { rows: nuevo } = await client.query<{ id: string }>(
        `insert into horarios_planificados (equipo_id, cancha_id, dia_semana, hora_inicio, duracion_minutos, entrenador_habitual_id, vigente_desde, vigente_hasta)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id`,
        [datos.equipoId, datos.canchaId, datos.diaSemana, datos.horaInicio, datos.duracionMinutos, datos.entrenadorId, datos.vigenteDesde, datos.vigenteHasta]
      )

      if (datos.fusionarConId) {
        await fusionarHorarios(client, nuevo[0].id, datos.fusionarConId)
        await sincronizarEntrenadorFusion(client, nuevo[0].id, datos.entrenadorId)
        await propagarEntrenadorASesionesFuturas(client, nuevo[0].id, datos.entrenadorId)
      }
      if (datos.compartirConId) {
        await actualizarComparticionHorario(client, nuevo[0].id, datos.compartirConId)
      }
      return { esAdmin: true as const, errorDisponibilidad: null }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (resultado.errorDisponibilidad) return { ok: false, error: resultado.errorDisponibilidad }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear: ' + (error as Error).message }
  }
}

export async function guardarHorarioEquipo(
  horarioId: string,
  datos: {
    diaSemana: number
    horaInicio: string
    duracionMinutos: number
    canchaId: string
    entrenadorId: string
    // Feature #75: vigencia del horario (YYYY-MM-DD); la fecha de fin es obligatoria.
    vigenteDesde: string
    vigenteHasta: string
    fusionarConId?: string | null
    compartirConId?: string | null
  }
): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

      const equipoId = await equipoDeHorario(client, horarioId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      const errorVigencia = equipoId ? await errorVigenciaDeEquipo(client, equipoId, datos.vigenteDesde, datos.vigenteHasta) : null
      if (errorVigencia) throw new Error(errorVigencia)

      const errorDisponibilidad = await errorCanchaNoDisponible(client, datos.canchaId)
      if (errorDisponibilidad) return { esAdmin: true as const, errorDisponibilidad }

      await client.query(
        `update horarios_planificados
            set dia_semana = $1, hora_inicio = $2, duracion_minutos = $3, cancha_id = $4, entrenador_habitual_id = $5,
                vigente_desde = $7, vigente_hasta = $8
          where id = $6`,
        [datos.diaSemana, datos.horaInicio, datos.duracionMinutos, datos.canchaId, datos.entrenadorId, horarioId, datos.vigenteDesde, datos.vigenteHasta]
      )

      await actualizarFusionHorario(client, horarioId, datos.fusionarConId ?? null)
      await actualizarComparticionHorario(client, horarioId, datos.compartirConId ?? null)
      await sincronizarEntrenadorFusion(client, horarioId, datos.entrenadorId)
      await propagarEntrenadorASesionesFuturas(client, horarioId, datos.entrenadorId)
      return { esAdmin: true as const, errorDisponibilidad: null }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (resultado.errorDisponibilidad) return { ok: false, error: resultado.errorDisponibilidad }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function dividirHorarioEquipo(horarioId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const equipoId = await equipoDeHorario(client, horarioId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      await dividirFusionHorario(client, horarioId)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido dividir: ' + (error as Error).message }
  }
}

export async function añadirDeportistaAEquipo(equipoId: string, personaId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      // Feature #638: darDeAltaEnEquipo rechaza un segundo equipo en la misma temporada.
      await darDeAltaEnEquipo(client, personaId, equipoId, null, [])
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
          ? 'Ese deportista ya está de alta en este equipo.'
          : 'No se ha podido añadir: ' + pgError.message,
    }
  }
}

export async function guardarDorsalYPosicionesDeportista(
  equipoDeportistaId: string,
  dorsalCamiseta: number | null,
  posiciones: { posicion: string; esPrincipal: boolean }[],
  // Feature #640: si otra alta activa del equipo tenía el cargo, se le quita
  // (se transfiere). Sin indicar (`undefined`, p. ej. desde la ficha del
  // deportista) no se toca.
  capitania?: Capitania | null
): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (capitania !== undefined && capitania !== null && !esCapitania(capitania)) return { ok: false, error: 'Capitanía no válida.' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update equipo_deportistas set dorsal_camiseta = $1 where id = $2',
        [dorsalCamiseta, equipoDeportistaId]
      )

      await reemplazarPosicionesDeportista(client, equipoDeportistaId, posiciones)
      if (capitania !== undefined) await asignarCapitania(client, equipoDeportistaId, capitania)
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
          ? 'No puede haber una posición repetida ni más de una posición principal.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

export async function darDeBajaDeportista(equipoDeportistaId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const equipoId = await equipoDeEquipoDeportista(client, equipoDeportistaId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update equipo_deportistas set fecha_baja = current_date where id = $1 and fecha_baja is null',
        [equipoDeportistaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido dar de baja: ' + (error as Error).message }
  }
}

export async function borrarHorarioEquipo(horarioId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // borrar_horario_planificado() es SECURITY DEFINER y ya comprueba
    // es_admin() internamente — mismo motivo que borrarEntrenamientoPuntual().
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const equipoId = await equipoDeHorario(client, horarioId)
      const errorTemporada = equipoId ? await errorTemporadaCerrada(client, equipoId) : null
      if (errorTemporada) throw new Error(errorTemporada)

      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from borrar_horario_planificado($1)',
        [horarioId]
      )
      return rows
    }, usuarioId)

    await avisarIncidenciasResueltas(incidenciasResueltas)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido borrar: ' + (error as Error).message }
  }
}
