'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, lecturaConPermiso } from '@/lib/actions/accion'
import { cualquierSesion } from '@/lib/actions/autorizaciones'
import { obtenerPaletaClub } from '@/lib/club'
import { marcadorDisponible } from '@/lib/marcador/disponible'
import { equiposParaMarcador, obtenerContextoMarcador, type ContextoMarcador } from '@/lib/marcador/partido'
import { accionesMarcador, puedeTenerMarcador, type AccionesMarcadorPartido } from '@/lib/marcador/plazos'
import { abrirMarcador, obtenerMarcadorGuardado } from '@/lib/marcador/registro'
import type { CronologiaPartido } from '@/lib/marcador/cronologia'
import { recogerMarcadores } from '@/lib/marcador/recogida'
import { obtenerCronologiaPartido, obtenerResultadosMarcador } from '@/lib/marcador/resultado'
import { esUuid } from '@/lib/validacion'

export type SituacionMarcador = {
  anotar: AccionesMarcadorPartido['anotar']
  /** Página pública para seguirlo, si se está jugando. */
  enlaceSeguir: string | null
}

const SIN_ACCIONES: SituacionMarcador = { anotar: null, enlaceSeguir: null }

/**
 * Qué se ofrece del marcador en directo en un partido (feature #1109) a quien
 * tiene la sesión: quién puede, `relacion_marcador_partido()`; cuándo,
 * `accionesMarcador`. Nunca devuelve la clave de edición ni el enlace para
 * anotar. Lo pasa `LayoutArea` a `ProveedorMarcador`.
 */
export async function obtenerSituacionMarcadorAction(partidoId: string): Promise<SituacionMarcador> {
  if (!esUuid(partidoId)) return SIN_ACCIONES
  const contexto = await lecturaConPermiso<ContextoMarcador | null>(cualquierSesion, (client) => obtenerContextoMarcador(client, partidoId), null)
  if (!contexto?.relacion || !puedeTenerMarcador(contexto.partido, new Date())) return SIN_ACCIONES
  if (!(await marcadorDisponible())) return SIN_ACCIONES

  const guardado = await obtenerMarcadorGuardado(contexto.partidoIds)
  // Feature #1110: ya hay resultado provisional que enseñar en la pantalla.
  if (guardado?.recienTerminado) refresh()
  const { anotar, seguir } = accionesMarcador(contexto.partido, contexto.relacion, guardado?.estado ?? 'sin_empezar', new Date())
  return { anotar, enlaceSeguir: seguir ? (guardado?.enlaceSeguir ?? null) : null }
}

export type ResultadoAnotarPartido = { ok: true; url: string } | { ok: false; error: string }

/**
 * «Anotar» y «Anotar yo» (feature #1109): el enlace para anotar el partido en
 * el marcador, creándolo la primera vez. Vuelve a comprobar todo, porque la
 * pantalla pudo quedarse abierta desde antes de que hubiera resultado. El
 * relevo lo confirma el propio marcador.
 */
export async function anotarPartidoAction(partidoId: string): Promise<ResultadoAnotarPartido> {
  if (!esUuid(partidoId)) return { ok: false, error: 'El partido no es válido.' }
  const lectura = await accionConPermiso(
    cualquierSesion,
    async (client) => ({ ok: true as const, contexto: await obtenerContextoMarcador(client, partidoId) }),
    { contexto: 'Error al abrir el marcador:' }
  )
  if (!lectura.ok) return lectura
  const { contexto } = lectura
  if (contexto?.relacion !== 'anotar') return { ok: false, error: 'No puedes anotar este partido.' }
  if (!(await marcadorDisponible())) return { ok: false, error: 'El club no tiene activado el marcador en directo.' }

  if (contexto.partido.estado === 'finalizado') {
    return { ok: false, error: 'Este partido ya tiene resultado, así que no se puede anotar.' }
  }
  const guardado = await obtenerMarcadorGuardado(contexto.partidoIds)
  if (guardado?.recienTerminado) refresh()
  if (guardado?.estado === 'terminado') return { ok: false, error: 'Este partido ya se ha terminado de anotar.' }
  const { anotar } = accionesMarcador(contexto.partido, contexto.relacion, guardado?.estado ?? 'sin_empezar', new Date())
  if (!anotar) {
    return { ok: false, error: 'Un partido se puede anotar desde una hora antes hasta cuatro horas después, si no está cancelado ni aplazado.' }
  }

  const { paleta } = await obtenerPaletaClub()
  const respuesta = await abrirMarcador(contexto.partidoIds, {
    teams: equiposParaMarcador(contexto.equipos, paleta.primario),
    bestOf: contexto.bestOf,
  })
  if (!respuesta.ok) {
    return {
      ok: false,
      error:
        respuesta.motivo === 'credencial' || respuesta.motivo === 'sin-configurar'
          ? 'La conexión con el marcador no funciona. Avisa al club.'
          : 'El marcador no responde ahora mismo. Inténtalo de nuevo.',
    }
  }
  return { ok: true, url: respuesta.datos.editUrl }
}

/** Más partidos en juego a la vez de los que puede tener un club. */
const MAXIMO_PARTIDOS_A_RECOGER = 50

/**
 * Pone al día los partidos de una pantalla que se estaban anotando (feature
 * #1110) y la recarga si alguno ha terminado. La llama `RecogidaMarcador`, ya
 * con la página pintada: un marcador lento no la retrasa.
 */
export async function recogerMarcadoresAction(partidoIds: string[]): Promise<void> {
  if (!Array.isArray(partidoIds) || partidoIds.length === 0 || partidoIds.length > MAXIMO_PARTIDOS_A_RECOGER || !partidoIds.every(esUuid)) return
  const pendientes = () =>
    lecturaConPermiso<string[] | null>(
      cualquierSesion,
      async (client) => [...(await obtenerResultadosMarcador(client, partidoIds))].flatMap(([id, r]) => (r.pendiente ? [id] : [])),
      null
    )
  const antes = await pendientes()
  if (!antes) return
  if (antes.length > 0 && (await marcadorDisponible())) await recogerMarcadores(antes)
  // También si lo recogió otra persona después de pintar esta pantalla.
  const ahora = antes.length > 0 ? await pendientes() : antes
  if (ahora && ahora.length < new Set(partidoIds).size) refresh()
}

/** «Ver cronología» (feature #1110): quién puede, `ve_cronologia_marcador()`. Con el marcador desactivado se sigue viendo. */
export async function obtenerCronologiaPartidoAction(partidoId: string): Promise<CronologiaPartido | null> {
  if (!esUuid(partidoId)) return null
  return lecturaConPermiso<CronologiaPartido | null>(cualquierSesion, (client) => obtenerCronologiaPartido(client, partidoId), null)
}
