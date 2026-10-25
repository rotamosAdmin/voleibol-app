'use server'

import { refresh, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { accionConSesion } from '@/lib/actions/accion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { usuarioArbitraPartido } from '@/lib/ligas/arbitrosLigaDb'
import {
  cambiarEstadoPartido,
  finalizarPartido,
  finalizarSet,
  guardarMarcadorParcial,
  marcarNoPresentado,
  marcarTiempoMuerto,
  quitarTiempoMuerto,
} from '@/lib/ligas/resultadosLigaDb'
import { obtenerActaPartido, type ActaPartidoLiga } from '@/lib/ligas/actaPartidoLigaDb'
import { ESTADOS_PARTIDO_LIGA, type Actor, type DecisionNoPresentado, type EstadoPartidoLiga, type TiempoMuertoLiga } from '@/lib/ligas/resultadoPartidoLiga'
import { esUuid } from '@/lib/validacion'

/**
 * Resultados de los partidos de liga (feature #831): los llevan el árbitro y
 * el organizador (admin y director técnico), con `introducirResultadosLiga`.
 * Anular un no presentado es solo del organizador (`gestionarDeportivo`) y
 * corregir un finalizado, solo del admin (`corregirPartidoFinalizadoLiga`,
 * feature #1019).
 * Un árbitro solo actúa sobre los partidos que cubre una asignación suya
 * (feature #875); el organizador, sobre cualquiera.
 * La validación que cuenta es la de lib/ligas/resultadosLigaDb.ts.
 */

export type ResultadoPartidoLiga = { ok: true } | { ok: false; error: string }

const ERROR_GENERICO = 'No se ha podido guardar el resultado. Inténtalo de nuevo.'

type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string }

/**
 * Ejecuta `accion` con el permiso de resultados comprobado. `actor` es el
 * papel con el que se hace el cambio. Con `lectura` no cambia nada (no
 * refresca las pantallas).
 */
async function conPermiso<T extends object = object>(
  partidoId: string,
  accion: (client: PoolClient, actor: Actor) => Promise<Resultado<T>>,
  { soloOrganizador = false, lectura = false }: { soloOrganizador?: boolean; lectura?: boolean } = {}
): Promise<Resultado<T>> {
  if (!esUuid(partidoId)) return { ok: false, error: 'El partido no es válido.' }
  const resultado = await accionConSesion<Resultado<T>>(
    async (client) => {
      const organizador = await comprobarPermiso(client, 'gestionarDeportivo')
      if (soloOrganizador && !organizador) return { ok: false, error: 'Solo el organizador de la liga puede anular un partido.' }
      if (!organizador && !(await comprobarPermiso(client, 'introducirResultadosLiga'))) {
        return { ok: false, error: 'No tienes permiso para introducir resultados.' }
      }
      if (!organizador && !(await usuarioArbitraPartido(client, partidoId))) {
        return { ok: false, error: 'Ese partido no está entre los que tienes asignados.' }
      }
      const administrador = organizador && (await comprobarPermiso(client, 'corregirPartidoFinalizadoLiga'))
      return accion(client, administrador ? 'administrador' : organizador ? 'organizador' : 'arbitro')
    },
    { contexto: 'Error al guardar el resultado de un partido de liga:', errorGenerico: ERROR_GENERICO }
  )
  if (resultado.ok && !lectura) {
    revalidatePath('/arbitro')
    revalidatePath('/admin/ligas', 'layout')
  }
  return resultado
}

/**
 * La pantalla se recarga tras las acciones que cambian el partido de golpe. El
 * marcador parcial (`guardarMarcadorLiga`, un toque por punto) y los tiempos
 * muertos no la recargan:
 * el modal lo hace al cerrarse (`ModalResultadoPartidoLiga`).
 */
function refrescarSiOk<T extends { ok: boolean }>(resultado: T): T {
  if (resultado.ok) refresh()
  return resultado
}

/** Empezar (→ en curso), volver a pendiente, corregir un finalizado (→ en curso, solo el admin) o reabrir un anulado. */
export async function cambiarEstadoPartidoLiga(partidoId: string, hacia: string): Promise<ResultadoPartidoLiga> {
  const estado = ESTADOS_PARTIDO_LIGA.find((e) => e === hacia) as EstadoPartidoLiga | undefined
  if (!estado) return { ok: false, error: 'Estado no válido.' }
  return refrescarSiOk(await conPermiso(partidoId, (client, actor) => cambiarEstadoPartido(client, partidoId, estado, actor)))
}

/**
 * Anota los sets de un partido en curso. `origen` (feature #876) dice si el
 * cambio es un toque del + o el − (`'paso'`) o puntos escritos (cualquier
 * otro valor); el servidor decide qué queda en la evolución del acta.
 * Los puntos irregulares (que incumplen las reglas de la edición) solo se
 * guardan con `aceptaIrregular`, el aviso aceptado por el árbitro.
 */
export async function guardarMarcadorLiga(partidoId: string, sets: unknown, origen?: string, aceptaIrregular?: boolean): Promise<ResultadoPartidoLiga> {
  return conPermiso(partidoId, (client) => guardarMarcadorParcial(client, partidoId, sets, origen === 'paso' ? 'paso' : 'manual', aceptaIrregular === true))
}

/** «Finalizar set» (feature #876): valida los sets anotados, cierra el último y abre el siguiente si no hay ganador. */
export async function finalizarSetLiga(
  partidoId: string,
  sets: unknown,
  aceptaIrregular?: boolean
): Promise<{ ok: true; decidido: boolean } | { ok: false; error: string }> {
  return refrescarSiOk(await conPermiso(partidoId, (client) => finalizarSet(client, partidoId, sets, aceptaIrregular === true)))
}

type ResultadoTiemposMuertos = { ok: true; tiemposMuertos: TiempoMuertoLiga[] } | { ok: false; error: string }

/**
 * Tiempo muerto que pide un equipo en un set (feature #1019), sin pasar del
 * máximo de la edición. Como el marcador punto a punto, no recarga la
 * pantalla: el modal lo hace al cerrarse.
 */
export async function marcarTiempoMuertoLiga(partidoId: string, set: unknown, equipo: unknown): Promise<ResultadoTiemposMuertos> {
  return conPermiso(partidoId, (client) => marcarTiempoMuerto(client, partidoId, set, equipo))
}

/** Quita el último tiempo muerto de un equipo en un set, marcado por error (feature #1019). */
export async function quitarTiempoMuertoLiga(partidoId: string, set: unknown, equipo: unknown): Promise<ResultadoTiemposMuertos> {
  return conPermiso(partidoId, (client) => quitarTiempoMuerto(client, partidoId, set, equipo))
}

/** Acta del partido (feature #876): quién lo arbitró, horas, sets y correcciones. Mismos permisos que llevar el partido. */
export async function obtenerActaLiga(partidoId: string): Promise<{ ok: true; acta: ActaPartidoLiga } | { ok: false; error: string }> {
  return conPermiso<{ acta: ActaPartidoLiga }>(
    partidoId,
    async (client) => {
      const acta = await obtenerActaPartido(client, partidoId)
      return acta ? { ok: true, acta } : { ok: false, error: 'El partido ya no existe. Recarga la página.' }
    },
    { lectura: true }
  )
}

/** Finaliza un partido en curso con el marcador completo. */
export async function finalizarPartidoLiga(partidoId: string, sets: unknown, aceptaIrregular?: boolean): Promise<ResultadoPartidoLiga> {
  return refrescarSiOk(await conPermiso(partidoId, (client) => finalizarPartido(client, partidoId, sets, aceptaIrregular === true)))
}

/** No presentado: anular el partido o 0-2 al ausente. Solo el organizador. */
export async function noPresentadoLiga(partidoId: string, ausente: string, decision: string): Promise<ResultadoPartidoLiga> {
  if (ausente !== 'local' && ausente !== 'visitante') return { ok: false, error: 'Indica quién no se presentó.' }
  if (decision !== 'anular' && decision !== 'derrota') return { ok: false, error: 'Indica qué hacer con el partido.' }
  return refrescarSiOk(await conPermiso(partidoId, (client) => marcarNoPresentado(client, partidoId, ausente, decision as DecisionNoPresentado), { soloOrganizador: true }))
}
