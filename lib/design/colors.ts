/**
 * Fuente única de verdad de la paleta cromática — ver docs/DESIGN.md §3.
 * Los mismos valores están declarados en `@theme` (app/globals.css) para
 * generar las utilidades de Tailwind (bg-club, text-club, etc.). Si cambia
 * un valor aquí, cambia también allí.
 */
export const colors = {
  club: '#0F5A2A',
  lima: '#8CC63F',
  competicion: '#F2C230',
  negro: '#111111',
  marfil: '#F5F5F0',
  textoSecundario: '#555555',
  linea: '#D8D5CF',
  superficie: '#FFFFFF',
  exito: '#2E7D32',
  advertencia: '#F2C230',
  error: '#D64545',
  informacion: '#2563EB',
} as const

export type ColorToken = keyof typeof colors
