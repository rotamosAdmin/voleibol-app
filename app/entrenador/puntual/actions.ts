'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export type CanchaPuntual = { id: string; nombre: string }
export type PabellonPuntual = { id: string; nombre: string; canchas: CanchaPuntual[] }
export type EquipoPuntual = { id: string; nombre: string; tipo_liga: string | null }

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function cargarDatosEntrenamientoPuntual(): Promise<{
  misEquipos: EquipoPuntual[]
  todosLosEquipos: EquipoPuntual[]
  pabellones: PabellonPuntual[]
}> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { misEquipos: [], todosLosEquipos: [], pabellones: [] }

  return conTransaccion(async (client) => {
    // Un mismo cliente pg no puede ejecutar consultas en paralelo (una sola
    // conexión) — secuencial, a diferencia del Promise.all() original con
    // supabase.from(), que sí abría una petición HTTP por consulta.
    const { rows: equipos } = await client.query<EquipoPuntual>('select id, nombre, tipo_liga from equipos order by nombre')
    const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>(
      'select id, nombre from pabellones order by nombre'
    )
    const { rows: canchas } = await client.query<{ id: string; nombre: string; pabellon_id: string }>(
      'select id, nombre, pabellon_id from canchas'
    )
    const { rows: misHorarios } = await client.query<{
      equipo_id: string
      equipo_nombre: string
      equipo_tipo_liga: string | null
    }>(
      `select h.equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga
       from horarios_recurrentes h
       join equipos eq on eq.id = h.equipo_id
       where h.entrenador_habitual_id = $1`,
      [usuarioId]
    )

    const vistos = new Set<string>()
    const misEquipos: EquipoPuntual[] = []
    for (const h of misHorarios) {
      if (!vistos.has(h.equipo_id)) {
        vistos.add(h.equipo_id)
        misEquipos.push({ id: h.equipo_id, nombre: h.equipo_nombre, tipo_liga: h.equipo_tipo_liga })
      }
    }

    const pabellones: PabellonPuntual[] = pabellonesRows.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      canchas: canchas.filter((c) => c.pabellon_id === p.id).map((c) => ({ id: c.id, nombre: c.nombre })),
    }))

    return {
      misEquipos,
      todosLosEquipos: equipos,
      pabellones: ordenarPabellonesConCanchas(pabellones),
    }
  }, usuarioId)
}

export type ConflictoHorarioPuntual = { equipo_nombre: string; hora_texto: string }

export async function comprobarConflictoHorarioPuntual(
  canchaId: string,
  fechaHora: string,
  duracionMinutos: number
): Promise<{ ok: true; conflictos: ConflictoHorarioPuntual[] } | { ok: false; error: string }> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const conflictos = await conTransaccion(async (client) => {
      const { rows } = await client.query<ConflictoHorarioPuntual>(
        'select equipo_nombre, hora_texto from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, fechaHora, duracionMinutos]
      )
      return rows
    }, usuarioId)

    return { ok: true, conflictos }
  } catch (error) {
    return { ok: false, error: 'No se ha podido comprobar disponibilidad: ' + (error as Error).message }
  }
}

export async function crearEntrenamientoPuntual(datos: {
  equipoId: string
  canchaId: string
  fechaHora: string
  duracionMinutos: number
  tipoBalon: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const incidenciaConflictoId = await conTransaccion(async (client) => {
      const { rows: disponiblesRows } = await client.query<{ disponibles: number }>(
        'select balones_disponibles_cancha($1, $2) as disponibles',
        [datos.canchaId, datos.tipoBalon]
      )

      const { rows: sesionRows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4, $5, $6) as id',
        [
          datos.equipoId,
          datos.canchaId,
          datos.fechaHora,
          disponiblesRows[0]?.disponibles ?? 0,
          datos.duracionMinutos,
          datos.tipoBalon,
        ]
      )
      const nuevaSesionId = sesionRows[0].id

      const { rows: incidenciaRows } = await client.query<{ id: string }>(
        `select id from incidencias where sesion_id = $1 and tipo = 'conflicto_horario' limit 1`,
        [nuevaSesionId]
      )
      return incidenciaRows[0]?.id ?? null
    }, usuarioId)

    // Si al crear el entrenamiento se ha detectado un solapamiento, la RPC ya
    // ha dejado creada una incidencia de tipo conflicto_horario — hay que
    // avisar al gestor de material por email, igual que con cualquier otra
    // incidencia (no bloquea la creación si falla). Ya en el servidor, se
    // llama directamente a notificarIncidencia() en vez de hacer fetch a
    // /api/notificar-incidencia.
    if (incidenciaConflictoId) {
      notificarIncidencia(incidenciaConflictoId).catch(() => {})
    }

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear el entrenamiento: ' + (error as Error).message }
  }
}
