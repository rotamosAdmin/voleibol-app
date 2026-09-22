'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export type ResultadoFamilia = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * Marca un tutor como contacto principal de su familia (issue #303) — el
 * índice único parcial `familia_tutores_un_contacto_principal` exige como
 * máximo un contacto principal por familia, así que hay que desmarcar al
 * resto en la misma transacción antes de marcar el nuevo.
 */
export async function marcarContactoPrincipal(familiaId: string, personaId: string): Promise<ResultadoFamilia> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update familia_tutores set es_contacto_principal = false where familia_id = $1', [familiaId])
      await client.query(
        'update familia_tutores set es_contacto_principal = true where familia_id = $1 and persona_id = $2',
        [familiaId, personaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/**
 * Ficha como jugador de un equipo a una persona que hoy es tutora pero no
 * jugadora (issue #304, sentido inverso de vincular una persona existente) —
 * añade el rol `jugador` (si no lo tenía ya) y da de alta en `equipo_jugadores`
 * en la misma transacción, mismo insert que `añadirJugadorAEquipo` de la
 * ficha de equipo. A partir de aquí ya aparece en el selector "Añadir
 * jugador" de cualquier otro equipo, sin duplicar ese mecanismo.
 */
export async function ficharComoJugador(personaId: string, equipoId: string): Promise<ResultadoFamilia> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        `insert into persona_roles (persona_id, rol, club_id) values ($1, 'jugador', club_unico_id())
         on conflict (persona_id, rol, club_id) do nothing`,
        [personaId]
      )
      await client.query('insert into equipo_jugadores (persona_id, equipo_id) values ($1, $2)', [personaId, equipoId])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error: pgError.code === '23505' ? 'Ya está de alta en ese equipo.' : 'No se ha podido fichar: ' + pgError.message,
    }
  }
}

export async function actualizarObservacionesFamilia(familiaId: string, observaciones: string): Promise<ResultadoFamilia> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update familias set observaciones = $1 where id = $2', [observaciones.trim() || null, familiaId])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}
