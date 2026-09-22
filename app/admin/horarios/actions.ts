'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { fusionarHorarios, actualizarFusionHorario, sincronizarEntrenadorFusion, dividirFusionHorario } from '@/lib/db/fusionHorarios'
import { errorCanchaNoDisponible } from '@/lib/db/comprobarDisponibilidadCancha'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

/** Resuelve el `equipo_id` de un horario planificado, para comprobar su temporada antes de escribir (issue #361). */
async function equipoDeHorario(client: PoolClient, horarioId: string): Promise<string | null> {
  const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from horarios_planificados where id = $1', [horarioId])
  return rows[0]?.equipo_id ?? null
}

export type ResultadoHorarios = { ok: true } | { ok: false; error: string }

type DatosHorario = {
  equipoId: string
  canchaId: string
  diaSemana: number
  horaInicio: string
  entrenadorId: string
  // Issue #259: ver la misma opción en app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts.
  fusionarConId?: string | null
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

export async function crearHorario(datos: DatosHorario): Promise<ResultadoHorarios> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return { esAdmin: false as const }

      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      const errorDisponibilidad = await errorCanchaNoDisponible(client, datos.canchaId)
      if (errorDisponibilidad) return { esAdmin: true as const, errorDisponibilidad }

      const { rows: nuevo } = await client.query<{ id: string }>(
        `insert into horarios_planificados (equipo_id, cancha_id, dia_semana, hora_inicio, entrenador_habitual_id)
         values ($1, $2, $3, $4, $5)
         returning id`,
        [datos.equipoId, datos.canchaId, datos.diaSemana, datos.horaInicio, datos.entrenadorId]
      )

      if (datos.fusionarConId) {
        await fusionarHorarios(client, nuevo[0].id, datos.fusionarConId)
        await sincronizarEntrenadorFusion(client, nuevo[0].id, datos.entrenadorId)
      }
      return { esAdmin: true as const, errorDisponibilidad: null }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (resultado.errorDisponibilidad) return { ok: false, error: resultado.errorDisponibilidad }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear el horario: ' + (error as Error).message }
  }
}

export async function guardarHorario(horarioId: string, datos: DatosHorario): Promise<ResultadoHorarios> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return { esAdmin: false as const }

      const equipoActualId = await equipoDeHorario(client, horarioId)
      const errorTemporada =
        (equipoActualId ? await errorTemporadaCerrada(client, equipoActualId) : null) ??
        (await errorTemporadaCerrada(client, datos.equipoId))
      if (errorTemporada) throw new Error(errorTemporada)

      const errorDisponibilidad = await errorCanchaNoDisponible(client, datos.canchaId)
      if (errorDisponibilidad) return { esAdmin: true as const, errorDisponibilidad }

      await client.query(
        `update horarios_planificados
            set equipo_id = $1, cancha_id = $2, dia_semana = $3, hora_inicio = $4, entrenador_habitual_id = $5
          where id = $6`,
        [datos.equipoId, datos.canchaId, datos.diaSemana, datos.horaInicio, datos.entrenadorId, horarioId]
      )

      await actualizarFusionHorario(client, horarioId, datos.fusionarConId ?? null)
      await sincronizarEntrenadorFusion(client, horarioId, datos.entrenadorId)
      return { esAdmin: true as const, errorDisponibilidad: null }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (resultado.errorDisponibilidad) return { ok: false, error: resultado.errorDisponibilidad }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function dividirHorario(horarioId: string): Promise<ResultadoHorarios> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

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

export async function borrarHorario(horarioId: string): Promise<ResultadoHorarios> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // borrar_horario_planificado() es SECURITY DEFINER y ya comprueba
    // es_admin() internamente (raise exception si no) — basta con invocarla
    // dentro de la misma transacción que fija app.current_user_id, sin
    // duplicar el chequeo aquí (mismo patrón que borrarHorarioEquipo, #152).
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

    // Si alguna sesión tenía un aviso de conflicto precisamente contra este
    // horario, la RPC ya lo ha resuelto — avisa por email de que ya no hay
    // conflicto, igual que al cancelar un entrenamiento. Ya en el servidor, se
    // llama directamente a notificarConflictoResuelto() en vez de hacer
    // fetch a /api/notificar-conflicto-resuelto.
    for (const fila of incidenciasResueltas) {
      notificarConflictoResuelto(fila.incidencia_id).catch(() => {})
    }

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido borrar: ' + (error as Error).message }
  }
}
