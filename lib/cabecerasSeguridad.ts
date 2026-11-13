// Cabeceras de seguridad HTTP de la app (techdebt #891). Las fijas van en
// `headers()` de `next.config.ts` (import relativo: ese fichero no resuelve el
// alias `@/`); la CSP lleva un nonce por petición y la pone `proxy.ts`.

/**
 * Rutas cuyo enlace lleva un token en la query (`?token=…`): sin Referer, ni
 * siquiera hacia el propio origen.
 */
export const RUTAS_CON_TOKEN = ['/restablecer-contrasena', '/aceptar-invitacion', '/aprobar-cambio-email', '/confirmar-email'] as const

/** Las mismas en todas las respuestas, incluidos los ficheros de `_next/static`. */
export const CABECERAS_FIJAS: { key: string; value: string }[] = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Lo mismo que `frame-ancestors 'none'` de la CSP, para los navegadores que
  // no la aplican.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // La foto de las incidencias y del cierre de pabellón usa
  // `<input type="file" capture>`, que abre la cámara del sistema y no pasa
  // por esta política: la app no necesita ningún permiso del navegador.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
]

/**
 * `false`: la CSP va efectiva (`Content-Security-Policy`). `true` la baja a
 * `Content-Security-Policy-Report-Only` (el navegador avisa en la consola de
 * lo que bloquearía, sin bloquearlo): sirve para depurar un bloqueo
 * inesperado sin romper la app.
 */
export const CSP_SOLO_INFORME = false

export const NOMBRE_CABECERA_CSP = CSP_SOLO_INFORME
  ? 'Content-Security-Policy-Report-Only'
  : 'Content-Security-Policy'

/** Nonce aleatorio de una petición (base64 de 16 bytes). */
export function generarNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64')
}

/**
 * Política de contenido de una petición. Los scripts, solo con el nonce (Next
 * lo lee de esta misma cabecera en la petición y se lo pone a los suyos);
 * `'strict-dynamic'` deja cargar los trozos que esos scripts piden después.
 * Los estilos admiten `'unsafe-inline'`: la paleta del club (`<style
 * id="paleta-club">` de `app/layout.tsx`) y los `style={{…}}` de los
 * componentes no pueden llevar nonce. Las imágenes vienen de la propia app,
 * de Supabase Storage (escudos, logos, fotos) y de vistas previas locales
 * (`blob:`, `data:`).
 */
export function politicaSeguridadContenido(
  nonce: string,
  { desarrollo, supabaseUrl }: { desarrollo: boolean; supabaseUrl: string | undefined }
): string {
  const storage = origenDe(supabaseUrl)
  const directivas = [
    "default-src 'self'",
    // React usa eval en desarrollo para reconstruir las trazas de error.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desarrollo ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${storage ? ` ${storage}` : ''}`,
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // En local la app va por http: no se fuerza https. En modo informe el
    // navegador la ignora (y avisa en la consola).
    ...(desarrollo || CSP_SOLO_INFORME ? [] : ['upgrade-insecure-requests']),
  ]
  return directivas.join('; ')
}

function origenDe(url: string | undefined): string | null {
  if (!url?.trim()) return null
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}
