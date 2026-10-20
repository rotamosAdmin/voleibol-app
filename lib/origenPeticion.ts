import { headers } from 'next/headers'

/**
 * Origen (protocolo + host) de la app, para construir URLs absolutas desde
 * un Server Action o Route Handler: los enlaces de los emails (recuperación,
 * invitación, cambio de email, privacidad) y el `redirect_uri` de Google.
 *
 * Sale de `APP_URL` (techdebt #891), nunca de la petición: con la cabecera
 * `Host`, una petición por otro dominio (una *preview*, un alias o un `Host`
 * manipulado) mandaría el enlace de restablecimiento a ese dominio. Sin
 * `APP_URL`, solo en desarrollo y en los tests se usa `Host`; en Producción
 * falla — mejor un error visible que un enlace a otro dominio.
 */
export async function origenActual(): Promise<string> {
  return resolverOrigen(await headers(), process.env)
}

export function resolverOrigen(cabeceras: Headers, env: Record<string, string | undefined>): string {
  const appUrl = env.APP_URL?.trim()
  if (appUrl) {
    let url: URL
    try {
      url = new URL(appUrl)
    } catch {
      throw new Error(`APP_URL no es una URL válida: «${appUrl}».`)
    }
    return url.origin
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Falta APP_URL: sin ella no se construyen enlaces absolutos (docs/ARCHITECTURE.md, «Variables de entorno»).')
  }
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
