'use server'

import { revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { cambiarEstadoPartido, finalizarPartido, guardarMarcadorParcial, marcarNoPresentado } from '@/lib/ligas/resultadosLigaDb'
import { ESTADOS_PARTIDO_LIGA, type Actor, type DecisionNoPresentado, type EstadoPartidoLiga } from '@/lib/ligas/resultadoPartidoLiga'

/**
 * Resultados de los partidos de liga (feature #831): los llevan el árbitro y
 * el organizador (admin y director técnico), con `introducirResultadosLiga`.
 * Anular un no presentado es solo del organizador (`gestionarDeportivo`).
 * La validación que cuenta es la de lib/ligas/resultadosLigaDb.ts.
 */

export type ResultadoPartidoLiga = { ok: true } | { ok: false; error: string }

const ERROR_GENERICO = 'No se ha podido guardar el resultado. Inténtalo de nuevo.'
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Ejecuta `accion` con el permiso de resultados comprobado y, después, avisa
 * de los solapes de entrenador que haya abierto la huella del cuadrante.
 * `actor` es el papel con el que se hace el cambio.
 */
async function conPermiso(
  partidoId: string,
  accion: (client: PoolClient, actor: Actor) => Promise<Resultado>,
  { soloOrganizador = false }: { soloOrganizador?: boolean } = {}
): Promise<ResultadoPartidoLiga> {
  if (!RE_UUID.test(partidoId)) return { ok: false, error: 'El partido no es válido.' }
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  try {
    const salida = await conTransaccion(async (client) => {
      const organizador = await comprobarPermiso(client, 'gestionarDeportivo')
      if (soloOrganizador && !organizador) return { resultado: { ok: false, error: 'Solo el organizador de la liga puede anular un partido.' } as Resultado, conflictos: null }
      if (!organizador && !(await comprobarPermiso(client, 'introducirResultadosLiga'))) {
        return { resultado: { ok: false, error: 'No tienes permiso para introducir resultados.' } as Resultado, conflictos: null }
      }
      const resultado = await accion(client, organizador ? 'organizador' : 'arbitro')
      // Cancelar o reabrir un partido toca el cuadrante: se recalculan los solapes dentro de la misma transacción.
      return { resultado, conflictos: resultado.ok ? await conflictosPartidoDeEstaTransaccion(client) : null }
    }, usuarioId)
    if (salida.conflictos) notificarConflictosPartido(salida.conflictos)
    if (salida.resultado.ok) {
      revalidatePath('/arbitro')
      revalidatePath('/admin/ligas', 'layout')
    }
    return salida.resultado
  } catch (error) {
    console.error('Error al guardar el resultado de un partido de liga:', error)
    return { ok: false, error: ERROR_GENERICO }
  }
}

/** Empezar (→ en curso), volver a pendiente, corregir un finalizado (→ en curso) o reabrir un anulado. */
export async function cambiarEstadoPartidoLiga(partidoId: string, hacia: string): Promise<ResultadoPartidoLiga> {
  const estado = ESTADOS_PARTIDO_LIGA.find((e) => e === hacia) as EstadoPartidoLiga | undefined
  if (!estado) return { ok: false, error: 'Estado no válido.' }
  return conPermiso(partidoId, (client, actor) => cambiarEstadoPartido(client, partidoId, estado, actor))
}

/** Anota los sets de un partido en curso. */
export async function guardarMarcadorLiga(partidoId: string, sets: unknown): Promise<ResultadoPartidoLiga> {
  return conPermiso(partidoId, (client) => guardarMarcadorParcial(client, partidoId, sets))
}

/** Finaliza un partido en curso con el marcador completo. */
export async function finalizarPartidoLiga(partidoId: string, sets: unknown): Promise<ResultadoPartidoLiga> {
  return conPermiso(partidoId, (client) => finalizarPartido(client, partidoId, sets))
}

/** No presentado: anular el partido o 0-2 al ausente. Solo el organizador. */
export async function noPresentadoLiga(partidoId: string, ausente: string, decision: string): Promise<ResultadoPartidoLiga> {
  if (ausente !== 'local' && ausente !== 'visitante') return { ok: false, error: 'Indica quién no se presentó.' }
  if (decision !== 'anular' && decision !== 'derrota') return { ok: false, error: 'Indica qué hacer con el partido.' }
  return conPermiso(partidoId, (client) => marcarNoPresentado(client, partidoId, ausente, decision as DecisionNoPresentado), { soloOrganizador: true })
}
