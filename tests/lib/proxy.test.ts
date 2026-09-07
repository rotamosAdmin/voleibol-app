import { NextRequest } from 'next/server'
import { describe, it, expect } from 'vitest'
import { proxy } from '@/proxy'
import { clienteComo } from '../setup/clienteComo'
import { construirCookieSesion } from '../setup/peticionComo'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'

// Regresión de la techdebt #173: el chequeo de "entrenador desactivado a
// mitad de sesión" (issue #8) leía perfiles.activo vía PostgREST — sin el
// fallback de app_current_user_id() a auth.uid(), esa lectura devolvería
// siempre null y el chequeo se saltaría en silencio. Ahora usa lib/db/, y el
// propio proxy.ts corre en runtime Node.js (pg no funciona en Edge).

async function construirPeticion(usuario: keyof typeof USUARIOS_PRUEBA, ruta = 'http://localhost/entrenador') {
  const cliente = await clienteComo(usuario)
  const {
    data: { session },
    error,
  } = await cliente.auth.getSession()
  if (error || !session) throw new Error(`No se pudo obtener la sesión de prueba de "${usuario}": ${error?.message}`)

  return new NextRequest(ruta, {
    headers: { cookie: construirCookieSesion(session) },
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
      await admin.from('perfiles').select('id').eq('email', USUARIOS_PRUEBA.entrenadorAjeno.email).single()
    ).data!.id as string

    await admin.from('perfiles').update({ activo: false }).eq('id', idAjeno)
    try {
      const request = await construirPeticion('entrenadorAjeno')
      const response = await proxy(request)
      expect(response.headers.get('location')).toMatch(/\/login$/)
    } finally {
      await admin.from('perfiles').update({ activo: true }).eq('id', idAjeno)
    }
  })
})
