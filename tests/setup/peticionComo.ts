import type { Session } from '@supabase/supabase-js'
import { clienteComo } from './clienteComo'
import { USUARIOS_PRUEBA } from './seedUsuarios'
import { almacenCookiePeticion } from './mockNextHeaders'

/**
 * Nombre de cookie que @supabase/ssr espera: `sb-<project-ref>-auth-token`.
 * El "project-ref" que calcula el SDK por defecto es el primer trozo del
 * hostname antes del primer punto — para Supabase local
 * (http://127.0.0.1:54321) eso da literalmente "127".
 */
export const NOMBRE_COOKIE_SESION = 'sb-127-auth-token'

/**
 * Reproduce el formato exacto que @supabase/ssr guarda en la cookie de
 * sesión: `base64-` + base64url(JSON.stringify(session)) — la sesión
 * completa (access_token, refresh_token, user, ...), no solo los tokens
 * sueltos (ese es el formato de un paquete distinto y obsoleto,
 * @supabase/auth-helpers-nextjs).
 */
export function construirCookieSesion(session: Session): string {
  const valor = 'base64-' + Buffer.from(JSON.stringify(session), 'utf-8').toString('base64url')
  return `${NOMBRE_COOKIE_SESION}=${valor}`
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
 * Inicia sesión real con clienteComo() y deja la cookie de sesión en el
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
  const cliente = await clienteComo(usuario)
  const {
    data: { session },
    error,
  } = await cliente.auth.getSession()
  if (error || !session) {
    throw new Error(`No se pudo obtener la sesión de prueba de "${usuario}": ${error?.message}`)
  }

  return peticionConSesion(session, handler, init)
}

/**
 * Igual que peticionComo(), pero para una sesión ya obtenida (p. ej. de un
 * usuario de prueba creado al vuelo, que no está en seedUsuarios.ts —
 * caso del entrenador inactivo en tests/api/registrarIntentoLoginBloqueado.test.ts).
 */
export async function peticionConSesion<T>(
  session: Session,
  handler: (request: Request) => Promise<T>,
  init: OpcionesPeticion = {}
): Promise<T> {
  const request = construirRequest(init)
  return almacenCookiePeticion.run(construirCookieSesion(session), () => handler(request))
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
  const cliente = await clienteComo(usuario)
  const {
    data: { session },
    error,
  } = await cliente.auth.getSession()
  if (error || !session) {
    throw new Error(`No se pudo obtener la sesión de prueba de "${usuario}": ${error?.message}`)
  }

  return almacenCookiePeticion.run(construirCookieSesion(session), accion)
}
