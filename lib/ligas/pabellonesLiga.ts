// Pabellones de una edición de liga (feature #829): validación pura,
// compartida por el formulario y las Server Actions de
// app/admin/ligas/actions.ts. Sin dependencias de servidor.

export const LONGITUD_MAXIMA_TEXTO_PABELLON = 120
export const CANCHA_1_POR_DEFECTO = 'Cancha 1'
export const CANCHA_2_POR_DEFECTO = 'Cancha 2'

export type PabellonExterno = {
  nombre: string
  direccion: string
  cancha1Nombre: string
  cancha2Nombre: string
}

export type ErroresPabellonExterno = Partial<Record<keyof PabellonExterno, string>>

export type ResultadoValidacionPabellon =
  | { ok: true; pabellon: PabellonExterno }
  | { ok: false; errores: ErroresPabellonExterno }

const CAMPOS: { campo: keyof PabellonExterno; obligatorio: string }[] = [
  { campo: 'nombre', obligatorio: 'El nombre es obligatorio.' },
  { campo: 'direccion', obligatorio: 'La dirección es obligatoria.' },
  { campo: 'cancha1Nombre', obligatorio: 'El nombre de la primera cancha es obligatorio.' },
  { campo: 'cancha2Nombre', obligatorio: 'El nombre de la segunda cancha es obligatorio.' },
]

/**
 * Pabellón externo: nombre, dirección y el nombre de sus dos canchas, todo
 * obligatorio y con las dos canchas distintas. Solo se leen los campos
 * conocidos.
 */
export function validarPabellonExterno(entrada: unknown): ResultadoValidacionPabellon {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const errores: ErroresPabellonExterno = {}
  const pabellon = {} as PabellonExterno
  for (const { campo, obligatorio } of CAMPOS) {
    const valor = typeof origen[campo] === 'string' ? (origen[campo] as string).trim().replace(/\s+/g, ' ') : ''
    if (valor === '') errores[campo] = obligatorio
    else if (valor.length > LONGITUD_MAXIMA_TEXTO_PABELLON) errores[campo] = `Máximo ${LONGITUD_MAXIMA_TEXTO_PABELLON} caracteres.`
    else pabellon[campo] = valor
  }
  if (!errores.cancha1Nombre && !errores.cancha2Nombre && pabellon.cancha1Nombre.toLowerCase() === pabellon.cancha2Nombre.toLowerCase()) {
    errores.cancha2Nombre = 'Las dos canchas deben tener nombres distintos.'
  }
  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, pabellon }
}

/** Pabellón del club: la primera cancha es obligatoria; la segunda, opcional y distinta. */
export function validarCanchasDelClub(
  cancha1Id: unknown,
  cancha2Id: unknown
): { ok: true; cancha1Id: string; cancha2Id: string | null } | { ok: false; error: string } {
  if (typeof cancha1Id !== 'string' || cancha1Id === '') return { ok: false, error: 'Elige la primera cancha.' }
  if (cancha2Id === null || cancha2Id === undefined || cancha2Id === '') return { ok: true, cancha1Id, cancha2Id: null }
  if (typeof cancha2Id !== 'string') return { ok: false, error: 'La segunda cancha no es válida.' }
  if (cancha2Id === cancha1Id) return { ok: false, error: 'Las dos canchas deben ser distintas.' }
  return { ok: true, cancha1Id, cancha2Id }
}
