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
