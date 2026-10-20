import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/auth/google/callback/route'
import { NOMBRE_COOKIE_ESTADO_GOOGLE } from '@/app/api/auth/google/route'
import { intercambiarCodigoPorPerfilGoogle } from '@/lib/auth/google'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Callback del login con Google (issue #502): sin red — el intercambio del
// código por el perfil de Google se sustituye por el perfil que fija cada test.
vi.mock('@/lib/auth/google', () => ({
  intercambiarCodigoPorPerfilGoogle: vi.fn(),
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const ESTADO = 'estado-de-prueba'

function peticionCallback(): NextRequest {
  return new NextRequest(`https://club.test/api/auth/google/callback?code=codigo&state=${ESTADO}`, {
    headers: { cookie: `${NOMBRE_COOKIE_ESTADO_GOOGLE}=${ESTADO}` },
  })
}

async function googleIdDe(usuarioId: string): Promise<string | null> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ google_id: string | null }>('select google_id from usuarios where id = $1', [usuarioId])
    return rows[0].google_id
  })
}

describe('GET /api/auth/google/callback', () => {
  it('vincula la cuenta cuyo email coincide (sin distinguir mayúsculas) y entra', async () => {
    const email = `google-exacto-${randomUUID()}@test.local`
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(email))
    const sub = `sub-${randomUUID()}`
    vi.mocked(intercambiarCodigoPorPerfilGoogle).mockResolvedValue({ sub, email: email.toUpperCase(), email_verified: true })

    const respuesta = await GET(peticionCallback())

    expect(new URL(respuesta.headers.get('location')!).pathname).toBe('/')
    expect(await googleIdDe(usuarioId)).toBe(sub)
  })

  // Bugfix #651: con `ilike`, una cuenta de Google verificada como
  // `google_comodin-…` se vinculaba a la cuenta `google-comodin-…` — toma de cuenta.
  it('un email de Google con `_` o `%` como comodín no vincula ni entra en otra cuenta', async () => {
    const email = `google-comodin-${randomUUID()}@test.local`
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(email))

    for (const patron of [email.replace('-', '_'), `${email.slice(0, 20)}%`]) {
      vi.mocked(intercambiarCodigoPorPerfilGoogle).mockResolvedValue({
        sub: `sub-${randomUUID()}`,
        email: patron,
        email_verified: true,
      })

      const respuesta = await GET(peticionCallback())

      expect(new URL(respuesta.headers.get('location')!).search).toBe('?error=google_sin_cuenta')
    }
    expect(await googleIdDe(usuarioId)).toBeNull()
  })

  // Techdebt #890: como en el login con contraseña, el intento de una cuenta
  // desactivada se rechaza igual que una inexistente y queda auditado.
  it('una cuenta desactivada no entra y el intento queda auditado', async () => {
    const email = `google-inactivo-${randomUUID()}@test.local`
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(email, { activo: false }))
    vi.mocked(intercambiarCodigoPorPerfilGoogle).mockResolvedValue({ sub: `sub-${randomUUID()}`, email, email_verified: true })

    const respuesta = await GET(peticionCallback())

    expect(new URL(respuesta.headers.get('location')!).search).toBe('?error=google_sin_cuenta')
    const intentos = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ email: string; tipo: string }>(
        'select email, tipo from historial_intentos_acceso_bloqueado where usuario_id = $1',
        [usuarioId]
      )
      return rows
    })
    expect(intentos).toEqual([{ email, tipo: 'login' }])
  })
})
