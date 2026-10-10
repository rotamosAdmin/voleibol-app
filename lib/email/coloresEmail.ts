import { obtenerPaletaClub } from '@/lib/club'
import type { PaletaClub } from '@/lib/paletaClub'

/**
 * Colores de los emails HTML (feature #715). Un email no puede leer las
 * variables CSS de `@theme` ni las clases de Tailwind, así que cada color va
 * en línea, pero sale de la paleta de Ajustes › Apariencia (feature #673) —
 * sin paleta guardada, de los valores por defecto de lib/paletaClub.ts —,
 * nunca de un hex escrito en la plantilla.
 */
export type ColoresEmail = {
  /** Títulos y enlaces (`text-club`). */
  primario: string
  /** Texto principal (`text-ink`). */
  texto: string
  /** Subtítulos, notas y pies (`text-text-secondary`). */
  textoSecundario: string
  /** Bordes (`border-line`). */
  borde: string
  /** Fondo de etiquetas pequeñas, p. ej. la duración (`bg-marfil`). */
  fondoEtiqueta: string
  /**
   * Fondo de los avisos: el mismo criterio que la app
   * (`bg-competicion/20 text-ink`, StatusBadge advertencia), pero ya
   * mezclado en un hex sólido — muchos clientes de correo (Outlook) no
   * entienden la transparencia.
   */
  fondoAviso: string
  textoAviso: string
}

/** `color` al `proporcion` (0-1) sobre `fondo`, como `color/20` en Tailwind. */
export function mezclarHex(color: string, fondo: string, proporcion: number): string {
  const canal = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5]
    .map((i) => Math.round(canal(color, i) * proporcion + canal(fondo, i) * (1 - proporcion)))
    .map((valor) => valor.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`
}

export function coloresEmail(paleta: PaletaClub): ColoresEmail {
  return {
    primario: paleta.primario,
    texto: paleta.acento,
    textoSecundario: paleta.textoSecundario,
    borde: paleta.bordes,
    fondoEtiqueta: paleta.fondo,
    fondoAviso: mezclarHex(paleta.secundario, paleta.tarjetas, 0.2),
    textoAviso: paleta.acento,
  }
}

export async function obtenerColoresEmail(): Promise<ColoresEmail> {
  return coloresEmail((await obtenerPaletaClub()).paleta)
}
