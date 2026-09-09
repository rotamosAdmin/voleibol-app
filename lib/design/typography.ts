/**
 * Tipografía — ver docs/DESIGN.md §4.
 *
 * Títulos: Oswald, siempre en mayúsculas, peso 700-800 (`--font-oswald`,
 * ya cargada en app/layout.tsx). DESIGN.md permite también Anton — la
 * migración se evalúa por separado en la tech debt #201; hasta que se
 * resuelva, todo el sistema de diseño usa Oswald.
 * Texto: Inter (`--font-inter`).
 */
export const typography = {
  fontDisplay: 'var(--font-oswald)',
  fontBody: 'var(--font-inter)',
  escala: {
    h1: 42,
    h2: 32,
    h3: 24,
    body: 16,
    small: 13,
    caption: 11,
  },
  peso: {
    regular: 400,
    medium: 500,
    semibold: 600,
    display: 700,
  },
} as const
