'use server'

import { refresh } from 'next/cache'
import { accionConPermiso } from '@/lib/actions/accion'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { validarBalonesAGuardar, type BalonesAGuardar } from '@/lib/pabellones/tiposBalon'
import { construirResumenAfectados, type FilaAfectado } from '@/lib/pabellones/resumenAfectados'
import { zonaClubDe } from '@/lib/club'
import { ERROR_NO_ADMIN, type ResultadoPabellones, guardarBalones } from './pabellonesComun'

/**
 * Solo el inventario de balones de una cancha (feature #604): lo que el
 * responsable de material puede editar en Pabellones (`gestionarBalones`).
 * Nombre, cierres y borrado siguen con `gestionarClub` (`actualizarCancha`).
 */
export async function actualizarBalonesCancha(id: string, balones: BalonesAGuardar): Promise<ResultadoPabellones> {
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarBalones',
    async (client) => {
      await guardarBalones(client, id, balonesValidos.valor)
      return { ok: true }
    },
    { contexto: 'Error al guardar los balones:', errorGenerico: 'No se ha podido guardar. Inténtalo de nuevo.', errorSinPermiso: 'No tienes permiso para editar los balones.' }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function actualizarCancha(
  id: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      await client.query('update canchas set nombre = $1 where id = $2', [nombre.trim(), id])
      await guardarBalones(client, id, balonesValidos.valor)
      return { ok: true }
    },
    { contexto: 'Error al guardar la cancha:', errorGenerico: 'No se ha podido guardar. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function borrarCancha(id: string, nombre: string): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      await client.query('delete from canchas where id = $1', [id])
      return { ok: true }
    },
    {
      contexto: 'Error al borrar la cancha:',
      errorSinPermiso: ERROR_NO_ADMIN,
      traducirError: (error) => mensajeErrorBorrado(error as { code?: string; message: string }, nombre),
    }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function crearCancha(
  pabellonId: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into canchas (pabellon_id, nombre) values ($1, $2) returning id',
        [pabellonId, nombre.trim()]
      )
      await guardarBalones(client, rows[0].id, balonesValidos.valor)
      return { ok: true }
    },
    { contexto: 'Error al añadir la cancha:', errorGenerico: 'No se ha podido añadir. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function cerrarCancha(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client, usuarioId) => {
      const { rows: canchaRows } = await client.query<{ pabellon_id: string }>(
        'select pabellon_id from canchas where id = $1',
        [id]
      )
      const pabellonId = canchaRows[0]?.pabellon_id
      if (!pabellonId) return { ok: false, error: 'La cancha ya no existe.' }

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
        [`${motivo}\n\n${construirResumenAfectados(afectados, await zonaClubDe(client))}`, pabellonId, id, usuarioId]
      )
      return { ok: true }
    },
    { contexto: 'Error al cerrar la cancha:', errorGenerico: 'No se ha podido cerrar la cancha. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function reabrirCancha(id: string): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      await client.query(
        'update canchas set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return { ok: true }
    },
    { contexto: 'Error al reabrir la cancha:', errorGenerico: 'No se ha podido reabrir. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}
