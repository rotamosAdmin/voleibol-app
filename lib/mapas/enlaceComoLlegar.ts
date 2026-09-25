/**
 * Dirección o, en su defecto, nombre del pabellón, para usar como consulta
 * de Google Maps — nunca vacío si hay al menos uno de los dos.
 */
function consultaMapa(direccion: string | null, nombrePabellon: string | null): string | null {
  return direccion?.trim() || nombrePabellon?.trim() || null
}

/**
 * URL de búsqueda de Google Maps para el botón "Cómo llegar" (issue #435).
 * Usa la dirección guardada del pabellón — `pabellones` no tiene
 * coordenadas propias, solo `direccion` (ver docs/DATABASE.md) — con el
 * nombre del pabellón como respaldo para que el enlace nunca quede vacío.
 * Issue #438: mismo mecanismo para el `direccion` de un partido visitante
 * (`partidos.direccion`), con `lugar` (texto libre) como respaldo.
 */
export function enlaceComoLlegar(direccion: string | null, nombrePabellon: string | null): string | null {
  const consulta = consultaMapa(direccion, nombrePabellon)
  if (!consulta) return null

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`
}

/**
 * URL de embebido de Google Maps sin API key (issue #438) — mecanismo
 * "legacy" de Google (`output=embed`), gratuito y sin cuota ni proyecto de
 * Google Cloud, a diferencia de la Embed API oficial. Sin SLA documentado,
 * pero es la única opción compatible con "recursos gratuitos únicamente"
 * (docs/CLAUDE.md) sin gestionar una API key.
 */
export function enlaceEmbedMapa(direccion: string | null, nombrePabellon: string | null): string | null {
  const consulta = consultaMapa(direccion, nombrePabellon)
  if (!consulta) return null

  return `https://maps.google.com/maps?q=${encodeURIComponent(consulta)}&output=embed`
}
