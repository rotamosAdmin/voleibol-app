'use server'

// Solo toma el usuario de la sesión y delega en `lib/entrenador/` (que abre su
// propia transacción): no abre ninguna aquí, así que no pasa por accion.ts.

import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerDetalleEquipoEntrenador, obtenerMisEquiposEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import { obtenerMiSemanaEntrenador, type MiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import { obtenerAsistenciaEventoEntrenador, type AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import {
  guardarConvocatoriaPartido,
  obtenerConvocablesOtrosEquipos,
  obtenerConvocatoriaPartidoEntrenador,
  type ConvocatoriaPartido,
  type DeportistaOtroEquipo,
  type ResultadoGuardarConvocatoria,
} from '@/lib/entrenador/convocatoriaPartido'
import { ERROR_SESION_CADUCADA } from '@/lib/actions/erroresBD'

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

/** Convocatoria de un partido — `onCargar` de `ConvocatoriaPartidoEntrenador` (feature #546). */
export async function cargarConvocatoriaPartido(partidoId: string): Promise<ConvocatoriaPartido | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerConvocatoriaPartidoEntrenador(usuarioId, partidoId)
}

/** Deportistas de otros equipos convocables al partido — `onBuscarOtrosEquipos` de `ConvocatoriaPartidoEntrenador` (feature #630). */
export async function cargarConvocablesOtrosEquipos(partidoId: string): Promise<DeportistaOtroEquipo[] | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null
  return obtenerConvocablesOtrosEquipos(usuarioId, partidoId)
}

/** Genera o edita la convocatoria de un partido — `onGuardar` de `ConvocatoriaPartidoEntrenador` (feature #546). */
export async function guardarConvocatoriaPartidoEntrenador(
  partidoId: string,
  personaIds: string[]
): Promise<ResultadoGuardarConvocatoria> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  if (!Array.isArray(personaIds) || !personaIds.every((id) => typeof id === 'string')) {
    return { ok: false, error: 'Datos de convocatoria no válidos' }
  }
  return guardarConvocatoriaPartido(usuarioId, partidoId, personaIds)
}
