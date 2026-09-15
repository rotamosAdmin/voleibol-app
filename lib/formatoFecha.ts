/**
 * Formatea una fecha ISO al estilo de club (DD/MM/AAAA HH:mm, Europe/Madrid).
 * Extraído de `PersonasExplorer` (issue #297) para reutilizarlo también en
 * la ficha de entrenador.
 */
export function formatoFecha(iso: string | null): string {
  if (!iso) return 'Nunca'
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}
