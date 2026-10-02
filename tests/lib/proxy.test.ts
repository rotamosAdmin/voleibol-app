import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { describe, it, expect } from 'vitest'
import { proxy } from '@/proxy'
import { clienteComo } from '../setup/clienteComo'
import { construirCookieSesion } from '../setup/peticionComo'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { hashToken } from '@/lib/auth/tokenHash'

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

    await admin.from('usuarios').update({ activo: false }).eq('id', idAjeno)
    try {
      const request = await construirPeticion('entrenadorAjeno')
      const response = await proxy(request)
      expect(response.headers.get('location')).toMatch(/\/login$/)
    } finally {
      await admin.from('usuarios').update({ activo: true }).eq('id', idAjeno)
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

  it('deja pasar /privacidad con sesión (enlace desde dentro de la app)', async () => {
    const response = await proxy(await construirPeticion('entrenadorAjeno', 'http://localhost/privacidad'))
    expect(response.headers.get('location')).toBeNull()
  })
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
    await conTransaccion(async (client) => {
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
