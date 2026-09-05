import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/auth/comprobar-acceso/route'
import { admin } from '../setup/seedUsuarios'

// Ruta pública (sin sesión) — no usa next/headers ni cookies, así que no
// hace falta pasar por peticionComo()/el mock de next/headers.
function construirRequest(body: unknown): Request {
  return new Request('http://localhost/api/auth/comprobar-acceso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/auth/comprobar-acceso', () => {
  it('un email de un perfil inactivo se marca como bloqueado y queda auditado', async () => {
    const email = `inactivo-${randomUUID()}@test.local`
    const { data: usuario, error } = await admin.auth.admin.createUser({
      email,
      password: 'Test1234!',
      email_confirm: true,
    })
    if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`)
    await admin.from('perfiles').update({ activo: false }).eq('id', usuario.user.id)

    const response = await POST(construirRequest({ email }))
    const cuerpo = await response.json()

    expect(cuerpo).toEqual({ bloqueado: true })

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('perfil_id', usuario.user.id)
      .eq('tipo', 'recuperacion_contrasena')
      .maybeSingle()
    expect(intento).not.toBeNull()

    await admin.auth.admin.deleteUser(usuario.user.id)
  })

  it('un email de un perfil activo NO se marca como bloqueado', async () => {
    const response = await POST(construirRequest({ email: 'admin@test.local' }))
    const cuerpo = await response.json()

    expect(cuerpo).toEqual({ bloqueado: false })
  })

  it('un email que no existe NO se marca como bloqueado (indistinguible de uno inactivo)', async () => {
    const response = await POST(construirRequest({ email: `no-existe-${randomUUID()}@test.local` }))
    const cuerpo = await response.json()

    expect(cuerpo).toEqual({ bloqueado: false })
  })
})
