import { AsyncLocalStorage } from 'node:async_hooks'
import { vi } from 'vitest'

/**
 * `next/headers`'s cookies() solo funciona dentro del pipeline de peticiones
 * real de Next.js (lee un AsyncLocalStorage interno que la propia Next.js
 * rellena al enrutar la petición). Al invocar el Route Handler exportado
 * directamente desde un test, sin servidor, ese contexto no existe y
 * cookies() lanza "cookies was called outside a request scope".
 *
 * La sustituimos por esta implementación, que lee la cabecera "cookie" que
 * cada test deja en este AsyncLocalStorage antes de invocar el handler
 * (ver tests/setup/peticionComo.ts) — cargada como setupFile de Vitest para
 * que el mock quede registrado antes de que cualquier test importe una ruta.
 */
export const almacenCookiePeticion = new AsyncLocalStorage<string>()

function parsearCookies(cabecera: string): Record<string, string> {
  const cookies: Record<string, string> = {}
  for (const par of cabecera.split(';')) {
    const separador = par.indexOf('=')
    if (separador === -1) continue
    const nombre = par.slice(0, separador).trim()
    const valor = par.slice(separador + 1).trim()
    if (nombre) cookies[nombre] = valor
  }
  return cookies
}

vi.mock('next/headers', () => ({
  cookies: async () => {
    const cookies = parsearCookies(almacenCookiePeticion.getStore() ?? '')
    return {
      getAll: () => Object.entries(cookies).map(([name, value]) => ({ name, value })),
      get: (name: string) => (cookies[name] !== undefined ? { name, value: cookies[name] } : undefined),
      set: () => {},
    }
  },
  // Sin cabeceras, como una petición local sin proxy: ipYUserAgentActuales()
  // devuelve IP nula (techdebt #654 la usa en el login). Los tests que
  // necesitan una IP mockean '@/lib/origenPeticion'.
  headers: async () => new Headers(),
}))
