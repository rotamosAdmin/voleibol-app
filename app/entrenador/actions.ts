'use server'

import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerDetalleEquipoEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

/** Detalle de un equipo del entrenador — `onCargarDetalle` de `MisEquiposEntrenador` (issue #529). */
export async function cargarDetalleEquipoEntrenador(equipoId: string): Promise<MiEquipoDeportista | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerDetalleEquipoEntrenador(usuarioId, equipoId)
}
