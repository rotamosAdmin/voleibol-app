'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'

export type ResultadoPabellones = { ok: true } | { ok: false; error: string }

type CanchaNueva = { nombre: string; balonesV4000: number; balonesV5000: number }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function crearPabellon(
  nombre: string,
  direccion: string,
  canchas: CanchaNueva[]
): Promise<ResultadoPabellones> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      const { rows: pabellonCreado } = await client.query<{ id: string }>(
        'insert into pabellones (nombre, direccion) values ($1, $2) returning id',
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
  const usuarioId = await usuarioActual()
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
  const usuarioId = await usuarioActual()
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
  const usuarioId = await usuarioActual()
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
  const usuarioId = await usuarioActual()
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
  const usuarioId = await usuarioActual()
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
