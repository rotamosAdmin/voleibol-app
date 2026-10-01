'use server'

import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerDetalleEquipoEntrenador, obtenerMisEquiposEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import { obtenerMiSemanaEntrenador, type MiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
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

/**
 * Otra semana de "Mi semana" — `onCargarSemana` de `MiSemanaEntrenador`
 * (issue #533). Los equipos se resuelven aquí, a partir de la sesión, en vez
 * de llegar del cliente; `inicioSemana` se normaliza a su lunes.
 */
export async function cargarMiSemanaEntrenador(inicioSemana: string): Promise<MiSemanaEntrenador | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId || !/^\d{4}-\d{2}-\d{2}$/.test(inicioSemana) || Number.isNaN(Date.parse(inicioSemana))) return null
  const equipos = await obtenerMisEquiposEntrenador(usuarioId)
  return obtenerMiSemanaEntrenador(
    equipos.map((e) => e.id),
    lunesDeLaSemana(inicioSemana),
    usuarioId
  )
}
