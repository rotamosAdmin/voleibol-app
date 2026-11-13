import { NextResponse, type NextRequest } from 'next/server'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { NOMBRE_COOKIE_SESION, opcionesCookieSesion, resolverSesion } from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { rutaExiste } from '@/lib/rutaExiste'
import { consultarAcusePendiente, type AcusePendiente } from '@/lib/acuseTextosLegales'
import { debeConfigurarSegundoFactor } from '@/lib/auth/segundoFactor'
import { NOMBRE_CABECERA_CSP, generarNonce, politicaSeguridadContenido } from '@/lib/cabecerasSeguridad'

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
  // Segundo paso del login (techdebt #1056): aún sin sesión, con la cookie
  // del login a medias.
  '/verificar-codigo',
  // Aprobación y confirmación de un cambio de email (features #675 y #1084):
  // el enlace puede abrirse en otro navegador o sin sesión; basta el token.
  '/aprobar-cambio-email',
  '/confirmar-email',
  '/api/auth/google',
  // Política de privacidad (feature #577): se informa antes de tener cuenta
  // (enlace del login) y también desde dentro de la app, con o sin sesión —
  // y desde la pantalla de acuse (#578) que bloquea el resto.
  '/privacidad',
  '/api/privacidad',
  // Contador de visitas de la web pública (feature #774): lo llama el
  // navegador de quien abre rotamos.github.io, sin sesión. Solo suma un
  // recuento y descarta lo que no viene de esa web.
  '/api/visitas-web-publica',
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
  // Manifiesto de la aplicación instalable (feature #1015): el navegador lo
  // pide sin sesión, también en el login; redirigido a /login, no se instala.
  '/manifest.webmanifest',
  // API pública de liga (feature #834): jornadas, resultados y clasificación
  // de una edición, solo lectura y sin datos personales, para webs de otros
  // clubes sin cuenta en la app.
  '/api/ligas/',
  // Acta pública de un partido de liga (feature #966): la URL permanente que
  // la API pública enlaza en `/resultados`, sin datos de personas.
  '/liga/acta/',
  // Lo piden los buscadores, sin sesión (app/robots.ts, techdebt #891).
  '/robots.txt',
  // Contacto de seguridad (RFC 9116, techdebt #1043), sin base de datos.
  '/.well-known/security.txt',
]

const RUTA_CAMBIO_CONTRASENA_INICIAL = '/cambiar-contrasena-inicial'
const RUTA_ACUSE_PRIVACIDAD = '/acuse-privacidad'
const RUTA_CONFIGURAR_SEGUNDO_FACTOR = '/configurar-verificacion'

function borrarCookieSesion(response: NextResponse) {
  response.cookies.set(NOMBRE_COOKIE_SESION, '', opcionesCookieSesion(0))
}

// Deja pasar la petición con la CSP de un nonce nuevo (techdebt #891): en la
// respuesta, para el navegador, y en la petición, de donde Next lo lee para
// ponérselo a sus scripts al renderizar. Las redirecciones no la necesitan.
function continuarConCsp(request: NextRequest) {
  const csp = politicaSeguridadContenido(generarNonce(), {
    desarrollo: process.env.NODE_ENV === 'development',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  })
  const cabecerasPeticion = new Headers(request.headers)
  cabecerasPeticion.set(NOMBRE_CABECERA_CSP, csp)
  const response = NextResponse.next({ request: { headers: cabecerasPeticion } })
  response.headers.set(NOMBRE_CABECERA_CSP, csp)
  return response
}

type Perfil = {
  activo: boolean
  debe_cambiar_contrasena: boolean
  debeConfigurarSegundoFactor: boolean
  acusePendiente: AcusePendiente | null
}

/**
 * Sesión, perfil y acuse pendiente en una sola transacción (techdebt #899).
 * Arranca como sistema (aún no se sabe quién es) y, para el acuse, pasa a
 * correr en nombre del usuario, como cualquier consulta suya. `perfil` es
 * null en las rutas públicas, que no lo necesitan, y si el usuario ya no
 * existe. Un usuario desactivado pierde aquí mismo la sesión. Cada petición
 * renueva la caducidad por inactividad (`resolverSesion`, techdebt #1042).
 */
async function resolverSesionYPerfil(
  tokenHash: string,
  conPerfil: boolean
): Promise<{ usuarioId: string | null; perfil: Perfil | null }> {
  return conTransaccionSistema(async (client) => {
    const sesion = await resolverSesion(client, tokenHash, true)
    if (!sesion) return { usuarioId: null, perfil: null }
    if (!conPerfil || sesion.activo === null || sesion.debeCambiarContrasena === null) {
      return { usuarioId: sesion.usuarioId, perfil: null }
    }

    if (!sesion.activo) {
      await client.query('delete from sesiones_autenticacion where token_hash = $1', [tokenHash])
      return {
        usuarioId: sesion.usuarioId,
        perfil: { activo: false, debe_cambiar_contrasena: sesion.debeCambiarContrasena, debeConfigurarSegundoFactor: false, acusePendiente: null },
      }
    }

    // Solo hace falta si va a poder navegar. El segundo factor, aún como
    // sistema: sus columnas son de `credenciales_usuario` (techdebt #1041).
    let acusePendiente: AcusePendiente | null = null
    let configurarSegundoFactor = false
    if (!sesion.debeCambiarContrasena) {
      configurarSegundoFactor = await debeConfigurarSegundoFactor(client, sesion.usuarioId)
      await client.query(`select set_config('app.contexto', '', true), set_config('app.current_user_id', $1, true)`, [sesion.usuarioId])
      acusePendiente = await consultarAcusePendiente(client, sesion.usuarioId)
    }
    return {
      usuarioId: sesion.usuarioId,
      perfil: { activo: true, debe_cambiar_contrasena: sesion.debeCambiarContrasena, debeConfigurarSegundoFactor: configurarSegundoFactor, acusePendiente },
    }
  })
}

export async function proxy(request: NextRequest) {
  const token = request.cookies.get(NOMBRE_COOKIE_SESION)?.value
  const esRutaPublica = RUTAS_PUBLICAS.some((ruta) => request.nextUrl.pathname.startsWith(ruta))

  // Un perfil desactivado a mitad de sesión pierde el acceso en su siguiente
  // petición a una ruta protegida, exactamente igual que un no autenticado y
  // sin ningún indicio del motivo (issue #8). Es la regla de la navegación:
  // las acciones y las rutas de `app/api` la aplican también por su cuenta
  // (`obtenerUsuarioActual`, techdebt #1042). Las rutas públicas no entran
  // aquí: /login, /recuperar-contrasena, /restablecer-contrasena y
  // /aceptar-invitacion ya hacen su propia comprobación de `activo` con su
  // mensaje genérico, y el enlace de restablecimiento o invitación tiene que
  // poder abrirse aunque el navegador tenga otra sesión abierta.
  const { usuarioId, perfil } = token ? await resolverSesionYPerfil(hashToken(token), !esRutaPublica) : { usuarioId: null, perfil: null }

  if (usuarioId && !esRutaPublica) {
    if (perfil && !perfil.activo) {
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

    // Verificación en dos pasos obligatoria para los roles de gestión
    // (techdebt #1056): mismo bloqueo, también para una sesión abierta antes
    // de que se exigiera, hasta configurarla en /configurar-verificacion. Las
    // acciones no lo comprueban: quien solo tiene la contraseña podría
    // igualmente configurarla, así que lo que protege es el segundo paso del
    // login de las cuentas que ya la tienen.
    if (perfil?.debeConfigurarSegundoFactor) {
      if (request.nextUrl.pathname !== RUTA_CONFIGURAR_SEGUNDO_FACTOR) {
        return NextResponse.redirect(new URL(RUTA_CONFIGURAR_SEGUNDO_FACTOR, request.url))
      }
    } else if (perfil?.acusePendiente && request.nextUrl.pathname !== RUTA_ACUSE_PRIVACIDAD) {
      // Acuse de la información de privacidad (feature #578, épica #572):
      // mismo bloqueo, después del cambio de contraseña inicial y del
      // segundo factor. Se pide en el primer acceso (también tras aceptar la
      // invitación), cuando se publica una versión nueva del texto y cuando a
      // un tutor le vinculan un hijo menor de 14 — ver consultarAcusePendiente().
      return NextResponse.redirect(new URL(RUTA_ACUSE_PRIVACIDAD, request.url))
    }
  }

  // No autenticado intentando entrar a una ruta protegida -> a login, salvo
  // que la ruta ni siquiera exista: ahí se deja pasar (issue #371) para que
  // Next.js resuelva su propio 404 (app/not-found.tsx) en vez de un login
  // engañoso que oculta el enlace roto.
  if (!usuarioId && !esRutaPublica) {
    if (!rutaExiste(request.nextUrl.pathname)) {
      return continuarConCsp(request)
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Autenticado intentando entrar a login -> a inicio. El resto de rutas
  // públicas (p. ej. /restablecer-contrasena con su token) sí se abren con
  // sesión: el enlace del email puede llegar a un navegador ya identificado.
  if (usuarioId && request.nextUrl.pathname.startsWith('/login')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return continuarConCsp(request)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|gif)$).*)'],
}
