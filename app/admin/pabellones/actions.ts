'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreDia } from '@/lib/diasSemana'

export type ResultadoPabellones = { ok: true } | { ok: false; error: string }

type CanchaNueva = { nombre: string; balonesV4000: number; balonesV5000: number }

type FilaAfectado = {
  equipo_id: string
  equipo_nombre: string
  cancha_id: string
  cancha_nombre: string
  origen: 'planificado' | 'puntual'
  dia_semana: number | null
  hora_inicio: string | null
  sesion_id: string | null
  fecha_hora: string | null
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

// Snapshot de texto en el momento del cierre (issue #258): el admin necesita
// una foto de a quién avisar ya mismo, no una lista que se recalcule sola si
// el horario cambia mientras el cierre sigue abierto.
function construirResumenAfectados(filas: FilaAfectado[]): string {
  if (filas.length === 0) return 'No hay equipos con entrenamientos futuros en este recurso.'

  const equipos = [...new Set(filas.map((f) => f.equipo_nombre))]
  const lineas = filas.map((f) =>
    f.origen === 'planificado'
      ? `- ${f.equipo_nombre} — ${nombreDia(f.dia_semana!)} ${f.hora_inicio!.slice(0, 5)} (${f.cancha_nombre}, horario planificado)`
      : `- ${f.equipo_nombre} — ${new Date(f.fecha_hora!).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${f.cancha_nombre}, entrenamiento puntual)`
  )

  return `Equipos afectados (${equipos.length}): ${equipos.join(', ')}.\n${lineas.join('\n')}`
}

export async function crearPabellon(
  nombre: string,
  direccion: string,
  canchas: CanchaNueva[]
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      const { rows: pabellonCreado } = await client.query<{ id: string }>(
        'insert into pabellones (nombre, direccion, club_id) values ($1, $2, club_unico_id()) returning id',
        [nombre.trim(), direccion.trim() || null]
      )
      const pabellonId = pabellonCreado[0].id

      for (const cancha of canchas) {
        await client.query(
          'insert into canchas (pabellon_id, nombre, balones_v4000, balones_v5000) values ($1, $2, $3, $4)',
          [pabellonId, cancha.nombre, cancha.balonesV4000, cancha.balonesV5000]
        )
      }
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear el pabellón: ' + (error as Error).message }
  }
}

export async function actualizarPabellon(
  id: string,
  nombre: string,
  direccion: string
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update pabellones set nombre = $1, direccion = $2 where id = $3', [
        nombre.trim(),
        direccion.trim() || null,
        id,
      ])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function borrarPabellon(id: string, nombre: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('delete from pabellones where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}

export async function actualizarCancha(
  id: string,
  nombre: string,
  balonesV4000: number,
  balonesV5000: number
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update canchas set nombre = $1, balones_v4000 = $2, balones_v5000 = $3 where id = $4', [
        nombre.trim(),
        balonesV4000,
        balonesV5000,
        id,
      ])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'Error al guardar: ' + (error as Error).message }
  }
}

export async function borrarCancha(id: string, nombre: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('delete from canchas where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}

export async function crearCancha(
  pabellonId: string,
  nombre: string,
  balonesV4000: number,
  balonesV5000: number
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        'insert into canchas (pabellon_id, nombre, balones_v4000, balones_v5000) values ($1, $2, $3, $4)',
        [pabellonId, nombre.trim(), balonesV4000, balonesV5000]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido añadir: ' + (error as Error).message }
  }
}

export async function cerrarPabellon(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre($1, null)`,
        [id]
      )

      await client.query(
        'update pabellones set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      await client.query(
        `insert into incidencias (tipo, descripcion, pabellon_id, reportado_por)
         values ('cierre_recurso', $1, $2, $3)`,
        [`${motivo}\n\n${construirResumenAfectados(afectados)}`, id, usuarioId]
      )

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cerrar el pabellón: ' + (error as Error).message }
  }
}

export async function reabrirPabellon(id: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        'update pabellones set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reabrir: ' + (error as Error).message }
  }
}

export async function cerrarCancha(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      const { rows: canchaRows } = await client.query<{ pabellon_id: string }>(
        'select pabellon_id from canchas where id = $1',
        [id]
      )
      const pabellonId = canchaRows[0]?.pabellon_id
      if (!pabellonId) throw new Error('Cancha no encontrada')

      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre(null, $1)`,
        [id]
      )

      await client.query(
        'update canchas set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      // La incidencia general exige pabellon_id (incidencia_tiene_ubicacion):
      // cancha_id sola no basta, igual que ya exige el selector del
      // formulario de incidencia general (docs/ARCHITECTURE.md, IncidentForm).
      await client.query(
        `insert into incidencias (tipo, descripcion, pabellon_id, cancha_id, reportado_por)
         values ('cierre_recurso', $1, $2, $3, $4)`,
        [`${motivo}\n\n${construirResumenAfectados(afectados)}`, pabellonId, id, usuarioId]
      )

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cerrar la cancha: ' + (error as Error).message }
  }
}

export async function reabrirCancha(id: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        'update canchas set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reabrir: ' + (error as Error).message }
  }
}
