'use server'

// Solo toma el usuario de la sesión y delega en `lib/entrenador/` (que abre su
// propia transacción): no abre ninguna aquí, así que no pasa por accion.ts.

import { revalidatePath } from 'next/cache'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import {
  obtenerEquiposEntrenador,
  obtenerMensajeVigenteEquipo,
  guardarMensajeEquipo,
  guardarMensajeEquipos,
  obtenerComunicadosVigentesEntrenador,
  type ComunicadoVigenteEntrenador,
  type EquipoEntrenador,
  type MensajeVigenteEquipo,
  type ResultadoGuardarMensajeEquipo,
} from '@/lib/entrenador/gestionarMensajeEquipo'
import { ERROR_SESION_CADUCADA } from '@/lib/actions/erroresBD'

export type { ComunicadoVigenteEntrenador, EquipoEntrenador, MensajeVigenteEquipo }

export async function cargarEquiposMensaje(): Promise<EquipoEntrenador[]> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return []
  return obtenerEquiposEntrenador(usuarioId)
}

export async function cargarMensajeVigente(equipoId: string): Promise<MensajeVigenteEquipo | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerMensajeVigenteEquipo(usuarioId, equipoId)
}

export async function guardarMensaje(datos: {
  equipoId: string
  titulo: string
  contenido: string
  expiraFecha: string | null
}): Promise<ResultadoGuardarMensajeEquipo> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  return guardarMensajeEquipo(usuarioId, datos)
}

/** Comunicados vigentes de todos los equipos del entrenador — datos de `MensajeEntrenadorEditable` (issue #527). */
export async function cargarComunicadosEntrenador(): Promise<ComunicadoVigenteEntrenador[]> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return []
  return obtenerComunicadosVigentesEntrenador(usuarioId)
}

/** Publica un comunicado para uno o varios equipos — `onGuardar` de `MensajeEntrenadorEditable` (issue #527). */
export async function guardarMensajeMultiequipo(datos: {
  equipoIds: string[]
  titulo: string
  contenido: string
  expiraFecha: string | null
}): Promise<ResultadoGuardarMensajeEquipo> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  const resultado = await guardarMensajeEquipos(usuarioId, datos)
  // Issue #525: la tarjeta del dashboard (/entrenador) recibe `comunicados`
  // del servidor — sin esto seguiría mostrando el comunicado anterior.
  if (resultado.ok) revalidatePath('/entrenador')
  return resultado
}
