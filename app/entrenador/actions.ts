'use server'

import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerDetalleEquipoEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import { obtenerAsistenciaEventoEntrenador, type AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

/** Detalle de un equipo del entrenador — `onCargarDetalle` de `MisEquiposEntrenador` (issue #529). */
export async function cargarDetalleEquipoEntrenador(equipoId: string): Promise<MiEquipoDeportista | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerDetalleEquipoEntrenador(usuarioId, equipoId)
}

/** Jugadoras y respuesta de asistencia de un evento — `onCargarAsistenciaEvento` de `AsistenciaEquipoEntrenador` (issue #530). */
export async function cargarAsistenciaEventoEntrenador(eventoId: string): Promise<AsistenciaJugadora[] | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerAsistenciaEventoEntrenador(usuarioId, eventoId)
}
