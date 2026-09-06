'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'

export type ResultadoHorarios = { ok: true } | { ok: false; error: string }

type DatosHorario = {
  equipoId: string
  canchaId: string
  diaSemana: number
  horaInicio: string
  entrenadorId: string
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function crearHorario(datos: DatosHorario): Promise<ResultadoHorarios> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `insert into horarios_recurrentes (equipo_id, cancha_id, dia_semana, hora_inicio, entrenador_habitual_id)
         values ($1, $2, $3, $4, $5)`,
        [datos.equipoId, datos.canchaId, datos.diaSemana, datos.horaInicio, datos.entrenadorId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear el horario: ' + (error as Error).message }
  }
}

export async function guardarHorario(horarioId: string, datos: DatosHorario): Promise<ResultadoHorarios> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `update horarios_recurrentes
            set equipo_id = $1, cancha_id = $2, dia_semana = $3, hora_inicio = $4, entrenador_habitual_id = $5
          where id = $6`,
        [datos.equipoId, datos.canchaId, datos.diaSemana, datos.horaInicio, datos.entrenadorId, horarioId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function borrarHorario(horarioId: string): Promise<ResultadoHorarios> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // borrar_horario_recurrente() es SECURITY DEFINER y ya comprueba
    // es_admin() internamente (raise exception si no) — basta con invocarla
    // dentro de la misma transacción que fija app.current_user_id, sin
    // duplicar el chequeo aquí (mismo patrón que borrarHorarioEquipo, #152).
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from borrar_horario_recurrente($1)',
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
