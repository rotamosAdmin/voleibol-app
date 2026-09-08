import { clienteComo } from './clienteComo'
import { USUARIOS_PRUEBA } from './seedUsuarios'
import { almacenCookiePeticion } from './mockNextHeaders'
import { NOMBRE_COOKIE_SESION } from '@/lib/auth/sesion'

export { NOMBRE_COOKIE_SESION }

/** Reproduce el formato exacto de la cookie de sesión propia (issue #177/#178): `sesion_token=<token>`. */
export function construirCookieSesion(token: string): string {
  return `${NOMBRE_COOKIE_SESION}=${token}`
}

interface OpcionesPeticion {
  method?: string
  url?: string
  body?: unknown
  headers?: Record<string, string>
}

function construirRequest(init: OpcionesPeticion): Request {
  return new Request(init.url ?? 'http://localhost/api/test', {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
}

/**
 * Invoca `handler(request)` (la función exportada de un Route Handler,
 * p. ej. `POST`/`GET` de `app/api/.../route.ts`) simulando que la petición
 * llega autenticada como `usuario` (uno de tests/setup/seedUsuarios.ts).
 *
 * Crea una sesión real con clienteComo() y deja la cookie de sesión en el
 * AsyncLocalStorage que lee el mock de `next/headers`
 * (tests/setup/mockNextHeaders.ts) — el propio `handler` no ve la cookie a
 * través del objeto Request, sino de ese almacén, porque cookies() de
 * Next.js no puede leer el Request directamente al invocar el handler sin
 * levantar servidor.
 */
export async function peticionComo<T>(
  usuario: keyof typeof USUARIOS_PRUEBA,
  handler: (request: Request) => Promise<T>,
  init: OpcionesPeticion = {}
): Promise<T> {
  const token = await clienteComo(usuario)
  return peticionConToken(token, handler, init)
}

/**
 * Igual que peticionComo(), pero para un token de sesión ya obtenido (p. ej.
 * de un usuario de prueba creado al vuelo, que no está en seedUsuarios.ts —
 * caso del entrenador inactivo en tests/api/registrarIntentoLoginBloqueado.test.ts).
 */
export async function peticionConToken<T>(
  token: string,
  handler: (request: Request) => Promise<T>,
  init: OpcionesPeticion = {}
): Promise<T> {
  const request = construirRequest(init)
  return almacenCookiePeticion.run(construirCookieSesion(token), () => handler(request))
}

/** Igual que peticionComo(), pero sin sesión — para probar el camino "no autenticado". */
export async function peticionSinSesion<T>(
  handler: (request: Request) => Promise<T>,
  init: OpcionesPeticion = {}
): Promise<T> {
  const request = construirRequest(init)
  return almacenCookiePeticion.run('', () => handler(request))
}

/**
 * Igual que peticionComo(), pero para invocar directamente una Server Action
 * ('use server') en vez de un Route Handler — `accion` no recibe ningún
 * `Request`, así que no hace falta construir uno.
 */
export async function accionComo<T>(usuario: keyof typeof USUARIOS_PRUEBA, accion: () => Promise<T>): Promise<T> {
  const token = await clienteComo(usuario)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}
