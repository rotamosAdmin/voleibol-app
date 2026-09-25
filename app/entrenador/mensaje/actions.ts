'use server'

import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import {
  obtenerEquiposEntrenador,
  obtenerMensajeVigenteEquipo,
  guardarMensajeEquipo,
  type EquipoEntrenador,
  type MensajeVigenteEquipo,
  type ResultadoGuardarMensajeEquipo,
} from '@/lib/entrenador/gestionarMensajeEquipo'

export type { EquipoEntrenador, MensajeVigenteEquipo }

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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  return guardarMensajeEquipo(usuarioId, datos)
}
