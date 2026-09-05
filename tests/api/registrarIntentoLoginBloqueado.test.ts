import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/auth/registrar-intento-login-bloqueado/route'
import { peticionConSesion, peticionSinSesion } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'

const PASSWORD = 'Test1234!'

// Este caso necesita un perfil inactivo con sesión todavía viva — ningún
// usuario de seedUsuarios.ts está inactivo, así que se crea uno propio aquí
// en vez de usar clienteComo()/peticionComo().
async function iniciarSesionComoInactivo() {
  const email = `inactivo-login-${randomUUID()}@test.local`
  const { data: usuario, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  })
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`)
  await admin.from('perfiles').update({ activo: false }).eq('id', usuario.user.id)

  const cliente = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
  const { data: sesion, error: errorLogin } = await cliente.auth.signInWithPassword({ email, password: PASSWORD })
  if (errorLogin || !sesion.session) throw new Error(`No se pudo iniciar sesión: ${errorLogin?.message}`)

  return { userId: usuario.user.id, session: sesion.session }
}

describe('POST /api/auth/registrar-intento-login-bloqueado', () => {
  it('un usuario autenticado (aunque su perfil esté inactivo) puede auditar su propio intento', async () => {
    const { userId, session } = await iniciarSesionComoInactivo()

    const response = await peticionConSesion(session, POST, { method: 'POST' })
    const cuerpo = await response.json()

    expect(response.status).toBe(200)
    expect(cuerpo).toEqual({ ok: true })

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('perfil_id', userId)
      .eq('tipo', 'login')
      .maybeSingle()
    expect(intento).not.toBeNull()

    await admin.auth.admin.deleteUser(userId)
  })

  it('sin sesión no se puede auditar nada', async () => {
    const response = await peticionSinSesion(POST, { method: 'POST' })

    expect(response.status).toBe(401)
  })
})
