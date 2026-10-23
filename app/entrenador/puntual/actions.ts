'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { errorCanchaNoDisponible } from '@/lib/db/comprobarDisponibilidadCancha'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerDuracionEntrenamientoClub } from '@/lib/club'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'
import { ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

type CanchaPuntual = { id: string; nombre: string }
export type PabellonPuntual = { id: string; nombre: string; canchas: CanchaPuntual[] }
export type EquipoPuntual = { id: string; nombre: string; tipo_liga: string | null }

const ERROR_SIN_PERMISO = 'No tienes permiso para crear entrenamientos puntuales.'

// Bugfix #652: entrenadores (en cualquier equipo) y el admin
// (`gestionarClub` es solo suyo) — lo mismo que exige la función SQL
// crear_entrenamiento_puntual(), que lo comprueba también por su cuenta.
async function puedeCrearEntrenamientoPuntual(client: PoolClient): Promise<boolean> {
  return (await comprobarPermiso(client, 'accederEntrenador')) || (await comprobarPermiso(client, 'gestionarClub'))
}

export async function cargarDatosEntrenamientoPuntual(): Promise<{
  misEquipos: EquipoPuntual[]
  todosLosEquipos: EquipoPuntual[]
  pabellones: PabellonPuntual[]
  /** Ajustes › General (feature #674): precarga la hora de fin. */
  duracionPorDefectoMinutos: number
}> {
  const vacio = { misEquipos: [], todosLosEquipos: [], pabellones: [], duracionPorDefectoMinutos: DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS }
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return vacio

  const datos = await conTransaccion(async (client) => {
    if (!(await puedeCrearEntrenamientoPuntual(client))) return null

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
       from horarios_planificados h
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
  if (!datos) return vacio
  return { ...datos, duracionPorDefectoMinutos: await obtenerDuracionEntrenamientoClub() }
}

export type ConflictoHorarioPuntual = { equipo_nombre: string; hora_texto: string; motivo: 'cancha' | 'equipo' }

export async function comprobarConflictoHorarioPuntual(
  canchaId: string,
  fechaHora: string,
  duracionMinutos: number,
  equipoId: string
): Promise<{ ok: true; conflictos: ConflictoHorarioPuntual[] } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await puedeCrearEntrenamientoPuntual(client))) return null
      const { rows } = await client.query<ConflictoHorarioPuntual>(
        'select equipo_nombre, hora_texto, motivo from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, fechaHora, duracionMinutos, equipoId]
      )
      return rows
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_SIN_PERMISO }
    return { ok: true, conflictos }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido comprobar disponibilidad')
  }
}

export async function crearEntrenamientoPuntual(datos: {
  equipoId: string
  canchaId: string
  fechaHora: string
  duracionMinutos: number
  tipoBalon: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await puedeCrearEntrenamientoPuntual(client))) {
        return { errorDisponibilidad: ERROR_SIN_PERMISO, incidenciaConflictoId: null }
      }

      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) return { errorDisponibilidad: errorTemporada, incidenciaConflictoId: null }

      const errorDisponibilidad = await errorCanchaNoDisponible(client, datos.canchaId)
      if (errorDisponibilidad) return { errorDisponibilidad, incidenciaConflictoId: null }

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
      return { errorDisponibilidad: null, incidenciaConflictoId: incidenciaRows[0]?.id ?? null }
    }, usuarioId)

    if (resultado.errorDisponibilidad) return { ok: false, error: resultado.errorDisponibilidad }

    // Si al crear el entrenamiento se ha detectado un solapamiento, la RPC ya
    // ha dejado creada una incidencia de tipo conflicto_horario — hay que
    // avisar al gestor de material por email, igual que con cualquier otra
    // incidencia (no bloquea la creación si falla). Ya en el servidor, se
    // llama directamente a notificarIncidencia() en vez de hacer fetch a
    // /api/notificar-incidencia.
    if (resultado.incidenciaConflictoId) {
      enSegundoPlano('notificarIncidencia', () => notificarIncidencia(resultado.incidenciaConflictoId))
    }

    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido crear el entrenamiento')
  }
}
