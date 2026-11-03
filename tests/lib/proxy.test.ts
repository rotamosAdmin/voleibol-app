import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { describe, it, expect, afterAll } from 'vitest'
import { proxy } from '@/proxy'
import { clienteComo } from '../setup/clienteComo'
import { construirCookieSesion } from '../setup/peticionComo'
import { admin, crearPerfilDePrueba, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { crearSesion } from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { NOMBRE_CABECERA_CSP } from '@/lib/cabecerasSeguridad'

// Regresión de la techdebt #173: el chequeo de "entrenador desactivado a
// mitad de sesión" (issue #8) leía perfiles.activo vía PostgREST — sin el
// fallback de app_current_user_id() a auth.uid(), esa lectura devolvería
// siempre null y el chequeo se saltaría en silencio. Ahora usa lib/db/, y el
// propio proxy.ts corre en runtime Node.js (pg no funciona en Edge).

async function construirPeticion(usuario: keyof typeof USUARIOS_PRUEBA, ruta = 'http://localhost/entrenador') {
  const token = await clienteComo(usuario)

  return new NextRequest(ruta, {
    headers: { cookie: construirCookieSesion(token) },
  })
}

describe('proxy — perfil desactivado a mitad de sesión', () => {
  it('a un entrenador activo lo deja pasar sin redirigir a login', async () => {
    const request = await construirPeticion('entrenadorAjeno')
    const response = await proxy(request)
    expect(response.headers.get('location')).toBeNull()
  })

  it('a un entrenador desactivado lo redirige a login y le cierra la sesión', async () => {
    const idAjeno = (
      await admin.from('usuarios').select('id').eq('email', USUARIOS_PRUEBA.entrenadorAjeno.email).single()
    ).data!.id as string

    const desde = new Date().toISOString()
    await admin.from('usuarios').update({ activo: false }).eq('id', idAjeno)
    try {
      const request = await construirPeticion('entrenadorAjeno')
      const response = await proxy(request)
      expect(response.headers.get('location')).toMatch(/\/login$/)
    } finally {
      await admin.from('usuarios').update({ activo: true }).eq('id', idAjeno)
      // Feature #637: el usuario base no se borra, así que su auditoría
      // (desactivar y reactivar) tampoco caería con él.
      await conTransaccionPropietario((client) =>
        client.query(
          `delete from auditoria_datos_personales
            where tabla = 'usuarios' and registro_id = $1 and creado_en >= $2`,
          [idAjeno, desde]
        )
      )
    }
  })
})

describe('proxy — rutas públicas', () => {
  it('deja pasar /aceptar-invitacion sin sesión (issue #180)', async () => {
    const request = new NextRequest('http://localhost/aceptar-invitacion?token=cualquiera')
    const response = await proxy(request)
    expect(response.headers.get('location')).toBeNull()
  })

  it('deja pasar /privacidad sin sesión (feature #577: se informa antes de tener cuenta)', async () => {
    const response = await proxy(new NextRequest('http://localhost/privacidad'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('deja pasar /api/privacidad sin sesión (feature #863: la modal de privacidad también se abre en el login)', async () => {
    const response = await proxy(new NextRequest('http://localhost/api/privacidad'))
    expect(response.status).toBe(200)
  })

  it('deja pasar /privacidad con sesión (enlace desde dentro de la app)', async () => {
    const response = await proxy(await construirPeticion('entrenadorAjeno', 'http://localhost/privacidad'))
    expect(response.headers.get('location')).toBeNull()
  })

  // Feature #834: la API pública de liga la consultan webs de otros clubes.
  it.each(['jornadas', 'resultados', 'clasificacion'])('deja pasar /api/ligas/…/%s sin sesión (feature #834)', async (dato) => {
    const response = await proxy(new NextRequest(`http://localhost/api/ligas/${randomUUID()}/${randomUUID()}/${dato}`))
    expect(response.headers.get('location')).toBeNull()
  })

  // Feature #585: el cron no tiene sesión; cada endpoint comprueba CRON_SECRET.
  it.each(['/api/cerrar-sesiones-vencidas', '/api/actualizar-competiciones', '/api/purgar-datos-vencidos', '/api/actualizar-partidos-jugados'])(
    'deja pasar el endpoint de cron %s sin sesión',
    async (ruta) => {
      const response = await proxy(new NextRequest(`http://localhost${ruta}`, { method: 'POST' }))
      expect(response.headers.get('location')).toBeNull()
    }
  )
})

describe('proxy — ruta inexistente (issue #371)', () => {
  it('una visita anónima a una ruta que no existe no redirige a login, deja pasar para que Next.js resuelva su propio 404', async () => {
    const request = new NextRequest('http://localhost/esto-no-existe-nunca')
    const response = await proxy(request)
    expect(response.headers.get('location')).toBeNull()
  })

  it('una visita anónima a una ruta protegida real sigue redirigiendo a login', async () => {
    const request = new NextRequest('http://localhost/entrenador')
    const response = await proxy(request)
    expect(response.headers.get('location')).toMatch(/\/login$/)
  })
})

describe('proxy — expiración de sesiones_autenticacion', () => {
  it('un token de una sesión ya expirada se trata como no autenticado', async () => {
    const idAjeno = (
      await admin.from('usuarios').select('id').eq('email', USUARIOS_PRUEBA.entrenadorAjeno.email).single()
    ).data!.id as string

    const token = randomUUID()
    await conTransaccionPropietario(async (client) => {
      await client.query(
        `insert into sesiones_autenticacion (token_hash, usuario_id, expira_en)
         values ($1, $2, now() - interval '1 day')`,
        [hashToken(token), idAjeno]
      )
    })

    const request = new NextRequest('http://localhost/entrenador', {
      headers: { cookie: construirCookieSesion(token) },
    })
    const response = await proxy(request)

    expect(response.headers.get('location')).toMatch(/\/login$/)
  })
})

describe('proxy — acuse de la información de privacidad (feature #578)', () => {
  const limpieza = registroDeLimpieza()
  afterAll(() => limpieza.limpiar())

  async function peticionDeUsuarioSinAcuse(ruta: string, opciones: { debeCambiarContrasena?: boolean } = {}) {
    const usuarioId = await crearPerfilDePrueba(`acuse-${randomUUID()}@test.local`)
    limpieza.usuario(usuarioId)
    if (opciones.debeCambiarContrasena) {
      await conTransaccionPropietario(async (client) => {
        await client.query('update usuarios set debe_cambiar_contrasena = true where id = $1', [usuarioId])
      })
    }
    const token = await crearSesion(usuarioId)
    return new NextRequest(ruta, { headers: { cookie: construirCookieSesion(token) } })
  }

  it('sin acuse de la versión vigente, redirige cualquier ruta protegida a /acuse-privacidad', async () => {
    const response = await proxy(await peticionDeUsuarioSinAcuse('http://localhost/entrenador'))
    expect(response.headers.get('location')).toMatch(/\/acuse-privacidad$/)
  })

  it('deja pasar la propia pantalla de acuse', async () => {
    const response = await proxy(await peticionDeUsuarioSinAcuse('http://localhost/acuse-privacidad'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('deja pasar /privacidad, que la pantalla de acuse enlaza', async () => {
    const response = await proxy(await peticionDeUsuarioSinAcuse('http://localhost/privacidad'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('el cambio de contraseña inicial va antes que el acuse', async () => {
    const response = await proxy(
      await peticionDeUsuarioSinAcuse('http://localhost/entrenador', { debeCambiarContrasena: true })
    )
    expect(response.headers.get('location')).toMatch(/\/cambiar-contrasena-inicial$/)
  })

  it('con el acuse ya registrado (usuarios de prueba sembrados) no redirige', async () => {
    const response = await proxy(await construirPeticion('entrenadorAjeno'))
    expect(response.headers.get('location')).toBeNull()
  })
})

describe('proxy — verificación en dos pasos obligatoria (techdebt #1056)', () => {
  const limpieza = registroDeLimpieza()
  afterAll(() => limpieza.limpiar())

  async function peticionDeGestion(ruta: string, opciones: { conSegundoFactor?: boolean } = {}) {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`segundo-factor-${randomUUID()}@test.local`, { rol: 'secretaria' }))
    if (opciones.conSegundoFactor) {
      await conTransaccionPropietario(async (client) => {
        await client.query(
          `insert into credenciales_usuario (usuario_id, totp_secreto_cifrado, totp_activado_en) values ($1, 'v1:prueba', now())`,
          [usuarioId]
        )
      })
    }
    const token = await crearSesion(usuarioId)
    return new NextRequest(ruta, { headers: { cookie: construirCookieSesion(token) } })
  }

  it('un rol de gestión sin activarla va a /configurar-verificacion, antes que al acuse', async () => {
    const response = await proxy(await peticionDeGestion('http://localhost/admin'))
    expect(response.headers.get('location')).toMatch(/\/configurar-verificacion$/)
  })

  it('deja pasar la propia pantalla de configurarla', async () => {
    const response = await proxy(await peticionDeGestion('http://localhost/configurar-verificacion'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('con ella activada sigue con lo demás (aquí, el acuse pendiente)', async () => {
    const response = await proxy(await peticionDeGestion('http://localhost/admin', { conSegundoFactor: true }))
    expect(response.headers.get('location')).toMatch(/\/acuse-privacidad$/)
  })

  it('un entrenador no la tiene obligatoria', async () => {
    const response = await proxy(await construirPeticion('entrenadorAjeno'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('deja pasar /verificar-codigo sin sesión', async () => {
    const response = await proxy(new NextRequest('http://localhost/verificar-codigo'))
    expect(response.headers.get('location')).toBeNull()
  })
})

describe('proxy — CSP (techdebt #891)', () => {
  it('pone la CSP con un nonce nuevo en la respuesta y en la petición que llega a Next', async () => {
    const primera = await proxy(new NextRequest('http://localhost/login'))
    const segunda = await proxy(new NextRequest('http://localhost/login'))
    const csp = primera.headers.get(NOMBRE_CABECERA_CSP)!
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1]
    expect(nonce).toBeTruthy()
    expect(segunda.headers.get(NOMBRE_CABECERA_CSP)).not.toContain(nonce)
    // NextResponse.next({ request }) reenvía las cabeceras de la petición así.
    expect(primera.headers.get(`x-middleware-request-${NOMBRE_CABECERA_CSP.toLowerCase()}`)).toBe(csp)
  })

  it('deja pasar /robots.txt sin sesión', async () => {
    const response = await proxy(new NextRequest('http://localhost/robots.txt'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('deja pasar el manifiesto de la aplicación instalable sin sesión (feature #1015)', async () => {
    const response = await proxy(new NextRequest('http://localhost/manifest.webmanifest'))
    expect(response.headers.get('location')).toBeNull()
  })
})
