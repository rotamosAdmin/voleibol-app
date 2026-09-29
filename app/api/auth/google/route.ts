import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { construirUrlAutorizacionGoogle } from '@/lib/auth/google'
import { origenActual } from '@/lib/origenPeticion'

export const NOMBRE_COOKIE_ESTADO_GOOGLE = 'google_oauth_state'

// Inicia el flujo OAuth (issue #502): genera un `state` de un solo uso
// contra CSRF, lo guarda en una cookie de corta duración y redirige al
// consentimiento de Google. El callback (./callback/route.ts) lo comprueba.
export async function GET() {
  const state = randomBytes(16).toString('hex')
  const redirectUri = `${await origenActual()}/api/auth/google/callback`
  const url = construirUrlAutorizacionGoogle(redirectUri, state)

  const respuesta = NextResponse.redirect(url)
  respuesta.cookies.set(NOMBRE_COOKIE_ESTADO_GOOGLE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 10 * 60,
  })
  return respuesta
}
