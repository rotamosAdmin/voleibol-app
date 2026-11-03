import 'server-only'

const URL_AUTORIZACION = 'https://accounts.google.com/o/oauth2/v2/auth'
const URL_TOKEN = 'https://oauth2.googleapis.com/token'
const URL_USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo'

export type PerfilGoogle = {
  sub: string
  email?: string
  email_verified?: boolean
  name?: string
}

/**
 * Flujo OAuth 2.0 estándar de Google (gratuito, sin librería adicional —
 * la app no usa `@supabase/supabase-js` para identidad desde la épica #120)
 * — issue #502. Requiere `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` en el
 * entorno (ver guía de Google Cloud Console dada al usuario en esa issue).
 */
export function construirUrlAutorizacionGoogle(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  })
  return `${URL_AUTORIZACION}?${params.toString()}`
}

export async function intercambiarCodigoPorPerfilGoogle(
  code: string,
  redirectUri: string
): Promise<PerfilGoogle | null> {
  const respuestaToken = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  if (!respuestaToken.ok) return null

  const datosToken = (await respuestaToken.json()) as { access_token?: string }
  if (!datosToken.access_token) return null

  const respuestaPerfil = await fetch(URL_USERINFO, {
    headers: { Authorization: `Bearer ${datosToken.access_token}` },
  })
  if (!respuestaPerfil.ok) return null

  return respuestaPerfil.json()
}
