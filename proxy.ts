import { NextResponse, type NextRequest } from 'next/server'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { NOMBRE_COOKIE_SESION, buscarSesionPorToken } from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { rutaExiste } from '@/lib/rutaExiste'
import { consultarAcusePendiente } from '@/lib/acuseTextosLegales'

// Nota: no hace falta declarar runtime Node.js aquí — un fichero llamado
// proxy.ts (a diferencia del middleware.ts anterior) siempre corre en
// Node.js, nunca en Edge. Next.js rechaza explícitamente cualquier
// "route segment config" (incluido `export const runtime`) en este
// fichero por eso mismo.

const RUTAS_PUBLICAS = [
  '/login',
  '/recuperar-contrasena',
  '/restablecer-contrasena',
  '/aceptar-invitacion',
  // Confirmación de un cambio de email (feature #675): el enlace puede
  // abrirse en otro navegador o sin sesión; basta el token.
  '/confirmar-email',
  '/api/auth/google',
  // Política de privacidad (feature #577): se informa antes de tener cuenta
  // (enlace del login) y también desde dentro de la app, con o sin sesión —
  // y desde la pantalla de acuse (#578) que bloquea el resto.
  '/privacidad',
  '/api/privacidad',
  // Endpoints de cron (feature #585): sin sesión de usuario, se protegen
  // ellos mismos con `Authorization: Bearer CRON_SECRET`. Sin esto, el
  // disparador externo recibía una redirección a /login.
  '/api/cerrar-sesiones-vencidas',
  '/api/actualizar-competiciones',
  '/api/purgar-datos-vencidos',
  '/api/actualizar-partidos-jugados',
  // Favicon del club (feature #672): el navegador lo pide en cualquier
  // pantalla, también en el login.
  '/api/club/icono',
  // API pública de liga (feature #834): jornadas, resultados y clasificación
  // de una edición, solo lectura y sin datos personales, para webs de otros
  // clubes sin cuenta en la app.
  '/api/ligas/',
]

const RUTA_CAMBIO_CONTRASENA_INICIAL = '/cambiar-contrasena-inicial'
const RUTA_ACUSE_PRIVACIDAD = '/acuse-privacidad'

function borrarCookieSesion(response: NextResponse) {
  response.cookies.set(NOMBRE_COOKIE_SESION, '', { path: '/', maxAge: 0 })
}

export async function proxy(request: NextRequest) {
  const token = request.cookies.get(NOMBRE_COOKIE_SESION)?.value
  const usuarioId = token ? await buscarSesionPorToken(hashToken(token)) : null

  const esRutaPublica = RUTAS_PUBLICAS.some((ruta) => request.nextUrl.pathname.startsWith(ruta))

  // Un perfil desactivado a mitad de sesión pierde el acceso en su siguiente
  // petición a una ruta protegida, exactamente igual que un no autenticado y
  // sin ningún indicio del motivo (issue #8). Las rutas públicas no entran
  // aquí: /login, /recuperar-contrasena, /restablecer-contrasena y
  // /aceptar-invitacion ya hacen su propia comprobación de `activo` con su
  // mensaje genérico específico — cerrar la sesión ya desde aquí les
  // rompería esa comprobación (p. ej. /restablecer-contrasena y
  // /aceptar-invitacion dependen de la sesión temporal del enlace).
  if (usuarioId && !esRutaPublica) {
    const perfil = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ activo: boolean; debe_cambiar_contrasena: boolean }>(
        'select activo, debe_cambiar_contrasena from usuarios where id = $1',
        [usuarioId]
      )
      if (!rows[0]) return null
      // Misma transacción (una sola conexión) para no sumar otro viaje a la
      // BD por petición; solo hace falta si va a poder navegar.
      const acusePendiente =
        rows[0].activo && !rows[0].debe_cambiar_contrasena ? await consultarAcusePendiente(client, usuarioId) : null
      return { ...rows[0], acusePendiente }
    }, usuarioId)

    if (perfil && !perfil.activo) {
      await conTransaccionSistema(async (client) => {
        await client.query('delete from sesiones_autenticacion where token_hash = $1', [hashToken(token!)])
      })
      const response = NextResponse.redirect(new URL('/login', request.url))
      borrarCookieSesion(response)
      return response
    }

    // Cuenta dada de alta solo con usuario/contraseña (issue #502): no puede
    // navegar a ninguna otra pantalla hasta fijar una contraseña propia
    // distinta de la inicial en /cambiar-contrasena-inicial.
    if (perfil?.activo && perfil.debe_cambiar_contrasena && request.nextUrl.pathname !== RUTA_CAMBIO_CONTRASENA_INICIAL) {
      return NextResponse.redirect(new URL(RUTA_CAMBIO_CONTRASENA_INICIAL, request.url))
    }

    // Acuse de la información de privacidad (feature #578, épica #572):
    // mismo bloqueo, después del cambio de contraseña inicial. Se pide en el
    // primer acceso (también tras aceptar la invitación), cuando se publica
    // una versión nueva del texto y cuando a un tutor le vinculan un hijo
    // menor de 14 — ver consultarAcusePendiente().
    if (perfil?.acusePendiente && request.nextUrl.pathname !== RUTA_ACUSE_PRIVACIDAD) {
      return NextResponse.redirect(new URL(RUTA_ACUSE_PRIVACIDAD, request.url))
    }
  }

  // No autenticado intentando entrar a una ruta protegida -> a login, salvo
  // que la ruta ni siquiera exista: ahí se deja pasar (issue #371) para que
  // Next.js resuelva su propio 404 (app/not-found.tsx) en vez de un login
  // engañoso que oculta el enlace roto.
  if (!usuarioId && !esRutaPublica) {
    if (!rutaExiste(request.nextUrl.pathname)) {
      return NextResponse.next({ request })
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Autenticado intentando entrar a login -> a inicio
  // (pero SÍ le dejamos entrar a /restablecer-contrasena aunque esté
  // autenticado, porque es el propio flujo el que le da una sesión
  // temporal de recuperación al pulsar el enlace del email)
  if (usuarioId && request.nextUrl.pathname.startsWith('/login')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return NextResponse.next({ request })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|gif)$).*)'],
}
