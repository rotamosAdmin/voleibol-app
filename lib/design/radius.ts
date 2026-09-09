/**
 * Radios de borde — ver docs/DESIGN.md §6. Nunca usar 16, 20 o 24 px.
 *
 * Coincide con la escala por defecto de Tailwind v4: `base` = `rounded-lg`
 * (8px), `pequeno` = `rounded` (4px).
 */
export const radius = {
  base: 8,
  pequeno: 4,
} as const

export type RadiusToken = keyof typeof radius
