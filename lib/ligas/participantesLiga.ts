// Participantes de una edición de liga (feature #829): validación pura,
// compartida por el formulario (aviso junto al campo) y las Server Actions de
// app/admin/ligas/actions.ts — la única validación que cuenta. Sin
// dependencias de servidor: acaba en el bundle del navegador.

export const LONGITUD_MAXIMA_NOMBRE_PARTICIPANTE = 80

export type ParticipanteExterno = { nombre: string; clubNombre: string }

export type ErroresParticipanteExterno = Partial<Record<keyof ParticipanteExterno, string>>

export type ResultadoValidacionParticipante =
  | { ok: true; participante: ParticipanteExterno }
  | { ok: false; errores: ErroresParticipanteExterno }

function texto(entrada: unknown): string {
  return typeof entrada === 'string' ? entrada.trim().replace(/\s+/g, ' ') : ''
}

function validarTexto(entrada: unknown, obligatorio: string): { ok: true; valor: string } | { ok: false; error: string } {
  const valor = texto(entrada)
  if (valor === '') return { ok: false, error: obligatorio }
  if (valor.length > LONGITUD_MAXIMA_NOMBRE_PARTICIPANTE) {
    return { ok: false, error: `Máximo ${LONGITUD_MAXIMA_NOMBRE_PARTICIPANTE} caracteres.` }
  }
  return { ok: true, valor }
}

/**
 * Equipo externo: nombre y club, los dos obligatorios (el club sirve al
 * generador de jornadas para preferir cruces entre clubes distintos). Solo se
 * leen los campos conocidos.
 */
export function validarParticipanteExterno(entrada: unknown): ResultadoValidacionParticipante {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const nombre = validarTexto(origen.nombre, 'El nombre del equipo es obligatorio.')
  const club = validarTexto(origen.clubNombre, 'El club es obligatorio.')
  const errores: ErroresParticipanteExterno = {
    ...(nombre.ok ? {} : { nombre: nombre.error }),
    ...(club.ok ? {} : { clubNombre: club.error }),
  }
  if (!nombre.ok || !club.ok) return { ok: false, errores }
  return { ok: true, participante: { nombre: nombre.valor, clubNombre: club.valor } }
}

/** Misma comparación que los índices únicos de `liga_participantes` (sin distinguir mayúsculas). */
export function mismoNombre(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
