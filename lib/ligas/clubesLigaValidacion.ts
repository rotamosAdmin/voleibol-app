// Validación de los datos de un club de liga (feature #851). Pura y sin
// dependencias de servidor: la usan el formulario (aviso inmediato) y la
// Server Action de app/admin/ligas/actions.ts — la única validación que cuenta.

import { esEmailValido } from '@/lib/validacionEmail'

export const LONGITUD_MAXIMA_CLUB = 80
export const LONGITUD_MAXIMA_CONTACTO = 120
export const LONGITUD_MAXIMA_NOTAS = 500

export type DatosClubLiga = {
  nombre: string
  contactoPersona: string | null
  contactoEmail: string | null
  contactoNotas: string | null
}

export type ErroresClubLiga = Partial<Record<keyof DatosClubLiga, string>>

export type ResultadoValidacionClub = { ok: true; club: DatosClubLiga } | { ok: false; errores: ErroresClubLiga }

function texto(entrada: unknown): string {
  return typeof entrada === 'string' ? entrada.trim().replace(/\s+/g, ' ') : ''
}

/** Nombre obligatorio; persona, email y notas/web opcionales (vacío = `null`). */
export function validarClubLiga(entrada: unknown): ResultadoValidacionClub {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const errores: ErroresClubLiga = {}
  const nombre = texto(origen.nombre)
  if (nombre === '') errores.nombre = 'El nombre del club es obligatorio.'
  else if (nombre.length > LONGITUD_MAXIMA_CLUB) errores.nombre = `Máximo ${LONGITUD_MAXIMA_CLUB} caracteres.`
  const persona = texto(origen.contactoPersona)
  if (persona.length > LONGITUD_MAXIMA_CONTACTO) errores.contactoPersona = `Máximo ${LONGITUD_MAXIMA_CONTACTO} caracteres.`
  const email = texto(origen.contactoEmail)
  if (email !== '' && (!esEmailValido(email) || email.length > LONGITUD_MAXIMA_CONTACTO)) errores.contactoEmail = 'Introduce un email válido.'
  const notas = texto(origen.contactoNotas)
  if (notas.length > LONGITUD_MAXIMA_NOTAS) errores.contactoNotas = `Máximo ${LONGITUD_MAXIMA_NOTAS} caracteres.`
  if (Object.keys(errores).length > 0) return { ok: false, errores }
  return {
    ok: true,
    club: { nombre, contactoPersona: persona || null, contactoEmail: email || null, contactoNotas: notas || null },
  }
}
