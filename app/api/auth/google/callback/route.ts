import { NextResponse, type NextRequest } from 'next/server'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { intercambiarCodigoPorPerfilGoogle } from '@/lib/auth/google'
import { abrirSesionTrasCredenciales } from '@/lib/auth/verificacionPendiente'
import { registrarIntentoBloqueado } from '@/lib/auth/accesoBloqueado'
import { origenActual } from '@/lib/origenPeticion'
import { NOMBRE_COOKIE_ESTADO_GOOGLE } from '../route'

// Callback del flujo OAuth (issue #502). Vinculación automática por email
// (decisión del usuario): si el email de la cuenta de Google coincide con
// un `usuarios.email` ya existente, se asocia `google_id` a esa cuenta en
// este primer login, sin paso manual. Si no coincide con ningún usuario
// existente, se rechaza — esta ruta no da de alta cuentas nuevas, solo
// vincula con cuentas ya creadas por un admin.
export async function GET(request: NextRequest) {
  const origen = await origenActual()
  const code = request.nextUrl.searchParams.get('code')
  const state = request.nextUrl.searchParams.get('state')
  const estadoCookie = request.cookies.get(NOMBRE_COOKIE_ESTADO_GOOGLE)?.value

  if (!code || !state || !estadoCookie || state !== estadoCookie) {
    return redirigirConError(origen, 'google')
  }

  const redirectUri = `${origen}/api/auth/google/callback`
  const perfil = await intercambiarCodigoPorPerfilGoogle(code, redirectUri)

  if (!perfil?.email || !perfil.email_verified) {
    return redirigirConError(origen, 'google')
  }

  const emailGoogle = perfil.email.trim()

  const usuario = await conTransaccionSistema(async (client) => {
    const { rows: porGoogleId } = await client.query<{ id: string; activo: boolean }>(
      `select u.id, u.activo
         from credenciales_usuario c
         join usuarios u on u.id = c.usuario_id
        where c.google_id = $1`,
      [perfil.sub]
    )
    let encontrado = porGoogleId[0] ?? null

    if (!encontrado) {
      // Igualdad exacta sin mayúsculas, nunca `ilike` (bugfix #651): con
      // comodines, una cuenta de Google `ana_perez@…` se vincularía a `ana.perez@…`.
      const { rows: vinculado } = await client.query<{ id: string; activo: boolean }>(
        `with vinculada as (
           insert into credenciales_usuario (usuario_id, google_id)
           select uc.id, $1 from usuarios_completos uc where lower(uc.email) = lower($2)
           on conflict (usuario_id) do update set google_id = excluded.google_id
             where credenciales_usuario.google_id is null
           returning usuario_id
         )
         select u.id, u.activo from vinculada v join usuarios u on u.id = v.usuario_id`,
        [perfil.sub, emailGoogle]
      )
      encontrado = vinculado[0] ?? null
    }

    // Un perfil desactivado se rechaza con el mismo error que una cuenta
    // inexistente y queda auditado, como en el login con contraseña.
    if (encontrado && !encontrado.activo) {
      await registrarIntentoBloqueado(client, emailGoogle, encontrado.id, 'login')
    }
    return encontrado
  })

  if (!usuario || !usuario.activo) {
    return redirigirConError(origen, 'google_sin_cuenta')
  }

  // Google no cuenta como segundo factor (techdebt #1056): con la
  // verificación activa, también se pide el código.
  const paso = await abrirSesionTrasCredenciales(usuario.id)

  const respuesta = NextResponse.redirect(new URL(paso === 'segundo_factor' ? '/verificar-codigo' : '/', origen))
  respuesta.cookies.set(NOMBRE_COOKIE_ESTADO_GOOGLE, '', { path: '/', maxAge: 0 })
  return respuesta
}

function redirigirConError(origen: string, codigo: string) {
  const respuesta = NextResponse.redirect(new URL(`/login?error=${codigo}`, origen))
  respuesta.cookies.set(NOMBRE_COOKIE_ESTADO_GOOGLE, '', { path: '/', maxAge: 0 })
  return respuesta
}
