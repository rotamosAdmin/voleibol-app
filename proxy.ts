import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const RUTAS_PUBLICAS = [
  '/login',
  '/recuperar-contrasena',
  '/restablecer-contrasena',
  // Llamada desde /recuperar-contrasena sin sesión (issue #8) — sin esta
  // excepción el proxy la redirige a /login antes de que llegue a
  // ejecutarse, devolviendo HTML donde el cliente espera JSON.
  '/api/auth/comprobar-acceso',
]

// Rutas que necesitan poder ejecutarse con la sesión de un perfil que ya se
// sabe inactivo, para poder registrar el propio intento bloqueado antes de
// que el cliente cierre la sesión (issue #8) — si el chequeo de `activo` de
// más abajo actuara aquí, cerraría la sesión y redirigiría a /login antes de
// que la ruta llegara a insertar el registro de auditoría. Sigue exigiendo
// sesión (no están en RUTAS_PUBLICAS): solo se exime del chequeo de `activo`.
const RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO = ['/api/auth/registrar-intento-login-bloqueado']

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const esRutaPublica = RUTAS_PUBLICAS.some((ruta) => request.nextUrl.pathname.startsWith(ruta))

  // Un perfil desactivado a mitad de sesión pierde el acceso en su siguiente
  // petición a una ruta protegida, exactamente igual que un no autenticado y
  // sin ningún indicio del motivo (issue #8). Las rutas públicas no entran
  // aquí: /login, /recuperar-contrasena y /restablecer-contrasena ya hacen
  // su propia comprobación de `activo` con su mensaje genérico específico —
  // cerrar la sesión ya desde aquí les rompería esa comprobación (p. ej.
  // /restablecer-contrasena depende de la sesión temporal del enlace).
  const esRutaExentaDeActivo = RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO.some((ruta) =>
    request.nextUrl.pathname.startsWith(ruta)
  )

  if (user && !esRutaPublica && !esRutaExentaDeActivo) {
    const { data: perfil } = await supabase
      .from('perfiles')
      .select('activo')
      .eq('id', user.id)
      .single()

    if (perfil && !perfil.activo) {
      await supabase.auth.signOut()
      return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  // No autenticado intentando entrar a una ruta protegida -> a login
  if (!user && !esRutaPublica) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Autenticado intentando entrar a login -> a inicio
  // (pero SÍ le dejamos entrar a /restablecer-contrasena aunque esté
  // autenticado, porque es el propio flujo el que le da una sesión
  // temporal de recuperación al pulsar el enlace del email)
  if (user && request.nextUrl.pathname.startsWith('/login')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|gif)$).*)'],
}
