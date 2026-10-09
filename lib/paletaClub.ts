/**
 * Paleta de colores del club (feature #673, Ajustes › Apariencia). Cada rol
 * sustituye un token de `@theme` (app/globals.css): app/layout.tsx redefine
 * su variable CSS (`--color-club`, …) y todas las utilidades Tailwind que
 * la leen (`bg-club`, `text-club/80`, …) cambian sin tocar ningún
 * componente. Fuera quedan, a propósito:
 * - `lima`: sin ningún uso en la app, editarlo no cambiaría nada.
 * - los semánticos (`success`, `warning`, `danger`, `info`): su significado
 *   no depende del club (la issue pide no sobrescribirlos).
 */

export const ROLES_PALETA = ['primario', 'secundario', 'acento', 'fondo', 'tarjetas', 'textoSecundario', 'bordes'] as const

export type RolPaleta = (typeof ROLES_PALETA)[number]

/** `#RRGGBB` en mayúsculas para cada rol. */
export type PaletaClub = Record<RolPaleta, string>

type DefinicionRol = {
  /** Variable CSS de `@theme` que sustituye. */
  variable: string
  etiqueta: string
  uso: string
  /** Mismo valor que `@theme` (lo comprueba tests/lib/paletaClub.test.ts). */
  porDefecto: string
}

export const DEFINICION_ROLES: Record<RolPaleta, DefinicionRol> = {
  primario: { variable: '--color-club', etiqueta: 'Color primario', uso: 'Cabecera, botones y elementos activos', porDefecto: '#0F5A2A' },
  secundario: { variable: '--color-competicion', etiqueta: 'Color secundario', uso: 'Acciones de competición', porDefecto: '#F2C230' },
  acento: { variable: '--color-ink', etiqueta: 'Color de acento', uso: 'Texto principal', porDefecto: '#111111' },
  fondo: { variable: '--color-marfil', etiqueta: 'Fondo', uso: 'Fondo general de la aplicación', porDefecto: '#F5F5F0' },
  tarjetas: { variable: '--color-surface', etiqueta: 'Tarjetas', uso: 'Tarjetas, campos y paneles', porDefecto: '#FFFFFF' },
  textoSecundario: { variable: '--color-text-secondary', etiqueta: 'Texto secundario', uso: 'Subtítulos y descripciones', porDefecto: '#555555' },
  bordes: { variable: '--color-line', etiqueta: 'Bordes', uso: 'Líneas y bordes', porDefecto: '#D8D5CF' },
}

export const PALETA_POR_DEFECTO: PaletaClub = Object.fromEntries(
  ROLES_PALETA.map((rol) => [rol, DEFINICION_ROLES[rol].porDefecto])
) as PaletaClub

/**
 * `#RRGGBB` en mayúsculas, o `null` si no es un color hexadecimal. Acepta
 * también la forma corta (`#abc`) y sin almohadilla, como se suele copiar.
 */
export function normalizarHex(valor: string): string | null {
  const limpio = valor.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(limpio)) {
    return `#${limpio
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`
  }
  if (/^[0-9a-f]{6}$/i.test(limpio)) return `#${limpio.toUpperCase()}`
  return null
}

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const canal = parseInt(hex.slice(i, i + 2), 16) / 255
    return canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Relación de contraste WCAG 2.x entre dos `#RRGGBB` (de 1 a 21). */
export function ratioContraste(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (oscuro + 0.05)
}

const BLANCO = '#FFFFFF'

type ParContraste = {
  id: string
  descripcion: string
  /** Color del primer plano: un rol o un color fijo (el blanco de `text-white`). */
  primerPlano: RolPaleta | typeof BLANCO
  fondo: RolPaleta
  /** 4,5:1 (texto, WCAG AA) bloquea el guardado; 3:1 (controles y foco) solo avisa. */
  minimo: 4.5 | 3
}

// Combinaciones reales de la app: texto blanco sobre `bg-club` (cabecera,
// PrimaryButton), `text-ink` sobre `bg-competicion` (PrimaryButton
// tono="accion", StatusBadge advertencia), texto y `text-club` sobre
// tarjetas y fondo, `focus:border-club` de los campos y `border-line` de
// campos y tarjetas.
const PARES: ParContraste[] = [
  { id: 'blanco-primario', descripcion: 'Texto blanco sobre el color primario', primerPlano: BLANCO, fondo: 'primario', minimo: 4.5 },
  { id: 'primario-tarjetas', descripcion: 'Texto en color primario sobre las tarjetas', primerPlano: 'primario', fondo: 'tarjetas', minimo: 4.5 },
  { id: 'acento-secundario', descripcion: 'Texto principal sobre el color secundario', primerPlano: 'acento', fondo: 'secundario', minimo: 4.5 },
  { id: 'acento-tarjetas', descripcion: 'Texto principal sobre las tarjetas', primerPlano: 'acento', fondo: 'tarjetas', minimo: 4.5 },
  { id: 'acento-fondo', descripcion: 'Texto principal sobre el fondo', primerPlano: 'acento', fondo: 'fondo', minimo: 4.5 },
  { id: 'secundario-tarjetas', descripcion: 'Texto secundario sobre las tarjetas', primerPlano: 'textoSecundario', fondo: 'tarjetas', minimo: 4.5 },
  { id: 'secundario-fondo', descripcion: 'Texto secundario sobre el fondo', primerPlano: 'textoSecundario', fondo: 'fondo', minimo: 4.5 },
  { id: 'foco-fondo', descripcion: 'Foco y controles en color primario sobre el fondo', primerPlano: 'primario', fondo: 'fondo', minimo: 3 },
  { id: 'bordes-tarjetas', descripcion: 'Bordes de campos y tarjetas', primerPlano: 'bordes', fondo: 'tarjetas', minimo: 3 },
]

export type ComprobacionContraste = {
  id: string
  descripcion: string
  /** Roles editables que intervienen (para señalar el aviso en cada uno). */
  roles: RolPaleta[]
  ratio: number
  minimo: number
  ok: boolean
  /** `true` si no cumplirla impide guardar (texto); `false`, solo aviso. */
  bloquea: boolean
}

export function comprobarContraste(paleta: PaletaClub): ComprobacionContraste[] {
  return PARES.map(({ id, descripcion, primerPlano, fondo, minimo }) => {
    const color = primerPlano === BLANCO ? BLANCO : paleta[primerPlano]
    const ratio = ratioContraste(color, paleta[fondo])
    return {
      id,
      descripcion,
      roles: primerPlano === BLANCO ? [fondo] : [primerPlano, fondo],
      ratio,
      minimo,
      ok: ratio >= minimo,
      bloquea: minimo === 4.5,
    }
  })
}

/** "4,52:1": se trunca, no se redondea, para no mostrar 4,5:1 en algo que no llega. */
export function formatearRatio(ratio: number): string {
  return `${(Math.floor(ratio * 100) / 100).toFixed(2).replace('.', ',')}:1`
}

export type ResultadoValidarPaleta =
  | { ok: true; paleta: PaletaClub }
  | { ok: false; error: string; errores: Partial<Record<RolPaleta, string>> }

/**
 * Valida una paleta completa (la del formulario o la que llega a la
 * acción): todos los roles, cada uno un color hexadecimal, y sin ningún
 * contraste de texto por debajo de 4,5:1. Los avisos de 3:1 no impiden
 * guardar (decisión de alcance de la feature #673).
 */
export function validarPaleta(entrada: unknown): ResultadoValidarPaleta {
  const errores: Partial<Record<RolPaleta, string>> = {}
  const paleta = {} as PaletaClub
  const objeto = typeof entrada === 'object' && entrada !== null ? (entrada as Record<string, unknown>) : {}
  for (const rol of ROLES_PALETA) {
    const valor = objeto[rol]
    const hex = typeof valor === 'string' ? normalizarHex(valor) : null
    if (!hex) errores[rol] = 'Introduce un color hexadecimal, por ejemplo #0F5A2A.'
    else paleta[rol] = hex
  }
  if (Object.keys(errores).length > 0) return { ok: false, error: 'Revisa los colores marcados.', errores }

  for (const comprobacion of comprobarContraste(paleta)) {
    if (comprobacion.ok || !comprobacion.bloquea) continue
    for (const rol of comprobacion.roles) {
      errores[rol] ??= `${comprobacion.descripcion}: ${formatearRatio(comprobacion.ratio)} (mínimo 4,5:1).`
    }
  }
  if (Object.keys(errores).length > 0) {
    return { ok: false, error: 'Algunos textos no tendrían contraste suficiente. Revisa los colores marcados.', errores }
  }
  return { ok: true, paleta }
}

/**
 * Paleta efectiva a partir de `clubes.paleta`: `null` (o cualquier valor
 * que ya no sea válido, p. ej. un rol añadido después) cae al valor por
 * defecto de cada rol, para no dejar nunca la app sin un color.
 */
export function paletaDesdeBD(valor: unknown): PaletaClub {
  const objeto = typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>) : {}
  const paleta = { ...PALETA_POR_DEFECTO }
  for (const rol of ROLES_PALETA) {
    const hex = typeof objeto[rol] === 'string' ? normalizarHex(objeto[rol] as string) : null
    if (hex) paleta[rol] = hex
  }
  return paleta
}

export function sonPaletasIguales(a: PaletaClub, b: PaletaClub): boolean {
  return ROLES_PALETA.every((rol) => a[rol] === b[rol])
}

export function esPaletaPorDefecto(paleta: PaletaClub): boolean {
  return sonPaletasIguales(paleta, PALETA_POR_DEFECTO)
}

/** `{ '--color-club': '#…', … }`, para el atributo `style` de la vista previa. */
export function variablesPaleta(paleta: PaletaClub): Record<string, string> {
  return Object.fromEntries(ROLES_PALETA.map((rol) => [DEFINICION_ROLES[rol].variable, paleta[rol]]))
}

/**
 * Regla `:root` que redefine los tokens con la paleta del club (la inyecta
 * app/layout.tsx). Sin capa (`@layer`), así que prevalece sobre las
 * variables de `@theme`, que Tailwind emite dentro de `@layer theme`. Los
 * valores ya vienen normalizados por `paletaDesdeBD`: solo `#RRGGBB`, nada
 * que pueda cerrar la etiqueta `<style>`.
 */
export function cssPaleta(paleta: PaletaClub): string {
  const declaraciones = Object.entries(variablesPaleta(paleta))
    .map(([variable, valor]) => `${variable}:${valor}`)
    .join(';')
  return `:root{${declaraciones}}`
}
