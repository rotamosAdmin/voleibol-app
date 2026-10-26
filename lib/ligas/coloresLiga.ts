import { PALETA_POR_DEFECTO, normalizarHex, validarPaleta, type PaletaClub } from '@/lib/paletaClub'

/**
 * Colores de una liga: la página pública de sus actas lleva su identidad, no
 * la del club organizador. Solo dos roles de la paleta del club (el
 * primario, `--color-club`, y el secundario, `--color-competicion`); el resto
 * es el de serie. `null`: sin color propio, el de serie.
 */
export type ColoresLiga = { primario: string | null; secundario: string | null }

export const SIN_COLORES_LIGA: ColoresLiga = { primario: null, secundario: null }

export type ErroresColoresLiga = { colorPrimario?: string; colorSecundario?: string }

/** Paleta de la página de una liga: la de serie con sus colores, nunca la del club. */
export function paletaDeLiga(colores: ColoresLiga): PaletaClub {
  return {
    ...PALETA_POR_DEFECTO,
    primario: colores.primario ?? PALETA_POR_DEFECTO.primario,
    secundario: colores.secundario ?? PALETA_POR_DEFECTO.secundario,
  }
}

/** Colores de la fila de `proveedores_competicion` (ya `#RRGGBB` por su `CHECK`; lo demás cae a `null`). */
export function coloresDeLiga(primario: string | null, secundario: string | null): ColoresLiga {
  return {
    primario: primario === null ? null : normalizarHex(primario),
    secundario: secundario === null ? null : normalizarHex(secundario),
  }
}

/**
 * Valida lo que llega del formulario: cada color vacío (sin color) o
 * hexadecimal, y con los mismos contrastes de texto que Ajustes › Apariencia
 * (texto blanco sobre el primario, texto sobre el secundario…).
 */
export function validarColoresLiga(
  primario: unknown,
  secundario: unknown
): { ok: true; colores: ColoresLiga } | { ok: false; errores: ErroresColoresLiga } {
  const errores: ErroresColoresLiga = {}
  const leer = (valor: unknown, clave: keyof ErroresColoresLiga): string | null => {
    if (valor === null || valor === undefined || (typeof valor === 'string' && valor.trim() === '')) return null
    const hex = typeof valor === 'string' ? normalizarHex(valor) : null
    if (!hex) errores[clave] = 'Introduce un color hexadecimal, por ejemplo #0F1F3D.'
    return hex
  }
  const colores: ColoresLiga = { primario: leer(primario, 'colorPrimario'), secundario: leer(secundario, 'colorSecundario') }
  if (errores.colorPrimario || errores.colorSecundario) return { ok: false, errores }

  const contraste = validarPaleta(paletaDeLiga(colores))
  if (!contraste.ok) {
    if (contraste.errores.primario) errores.colorPrimario = contraste.errores.primario
    if (contraste.errores.secundario) errores.colorSecundario = contraste.errores.secundario
    return { ok: false, errores }
  }
  return { ok: true, colores }
}
