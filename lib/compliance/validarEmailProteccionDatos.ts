import { esEmailValido } from '@/lib/identidadClub'

// Aparte de emailProteccionDatos.ts a propósito: ese importa la base de datos
// (pg) y el componente cliente del modal solo necesita esto.

export const LONGITUD_MAXIMA_EMAIL_PROTECCION_DATOS = 254

export type ValidacionEmailProteccionDatos = { ok: true; email: string } | { ok: false; error: string }

/** Obligatorio, con formato de email y en minúsculas (como el instalador del club). */
export function validarEmailProteccionDatos(entrada: unknown): ValidacionEmailProteccionDatos {
  const email = typeof entrada === 'string' ? entrada.trim().toLowerCase() : ''
  if (email === '') return { ok: false, error: 'Este campo es obligatorio.' }
  if (email.length > LONGITUD_MAXIMA_EMAIL_PROTECCION_DATOS || !esEmailValido(email)) {
    return { ok: false, error: 'Email no válido.' }
  }
  return { ok: true, email }
}
