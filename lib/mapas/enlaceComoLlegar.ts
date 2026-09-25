/**
 * URL de búsqueda de Google Maps para el botón "Cómo llegar" (issue #435).
 * Usa la dirección guardada del pabellón — `pabellones` no tiene
 * coordenadas propias, solo `direccion` (ver docs/DATABASE.md) — con el
 * nombre del pabellón como respaldo para que el enlace nunca quede vacío.
 * La #438 (Integración con Google Maps) es la que decidirá si esto se
 * amplía a otros tipos de evento (partidos fuera, etc.); este helper ya
 * queda listo para que la reutilice sin duplicar la construcción de la URL.
 */
export function enlaceComoLlegar(direccion: string | null, nombrePabellon: string | null): string | null {
  const consulta = direccion?.trim() || nombrePabellon?.trim()
  if (!consulta) return null

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`
}
