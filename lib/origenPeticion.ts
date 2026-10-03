import { headers } from 'next/headers'

/**
 * Origen (protocolo + host) de la petición actual, para construir URLs
 * absolutas (p. ej. `redirectTo` de `resetPasswordForEmail`) desde un Server
 * Action — no hay `window.location.origin` en el servidor. Solo utilizable
 * dentro de una Server Action o Route Handler (usa `headers()` de
 * `next/headers`).
 */
export async function origenActual(): Promise<string> {
  const cabeceras = await headers()
  const host = cabeceras.get('host') ?? 'localhost:3000'
  const proto = cabeceras.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

/**
 * IP del cliente y user agent de la petición actual, para la evidencia del
 * acuse de privacidad (feature #578). En Vercel la IP real es la primera de
 * `x-forwarded-for` (las siguientes son proxies); en local puede no haber
 * ninguna. Mismo requisito que `origenActual()`: Server Action o Route
 * Handler.
 */
export async function ipYUserAgentActuales(): Promise<{ ip: string | null; userAgent: string | null }> {
  const cabeceras = await headers()
  const ip = cabeceras.get('x-forwarded-for')?.split(',')[0]?.trim() || cabeceras.get('x-real-ip')?.trim() || null
  return { ip, userAgent: cabeceras.get('user-agent') }
}
