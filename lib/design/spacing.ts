/**
 * Sistema de espaciado de 8 px — ver docs/DESIGN.md §5. No usar valores
 * arbitrarios fuera de esta escala.
 *
 * Coincide con la escala por defecto de Tailwind (múltiplos de 4px), así que
 * no hace falta redefinirla en `@theme`: 8px = `2`, 12px = `3`, 16px = `4`,
 * 24px = `6`, 32px = `8`, 40px = `10`, 48px = `12`, 64px = `16`.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  huge: 48,
  giant: 64,
} as const

export type SpacingToken = keyof typeof spacing
