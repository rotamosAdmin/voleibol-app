import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, it, expect } from 'vitest'
import {
  comprobarAccesoBloqueadoPorEmail,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'

// Reemplaza a tests/api/comprobarAcceso.test.ts y
// tests/api/registrarIntentoLoginBloqueado.test.ts (techdebt #118): esa
// lógica ya no vive en rutas API llamadas por fetch desde el navegador, sino
// en estas funciones puras que invocan directamente los Server Actions de
// lib/actions/auth.ts — se testean aquí sin pasar por next/headers/cookies
// porque reciben el cliente de Supabase ya autenticado como parámetro.

const PASSWORD = 'Test1234!'

async function crearUsuarioInactivo(prefijo: string) {
  const email = `${prefijo}-${randomUUID()}@test.local`
  const { data: usuario, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  })
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`)
  await admin.from('perfiles').update({ activo: false }).eq('id', usuario.user.id)

  const cliente = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
  const { error: errorLogin } = await cliente.auth.signInWithPassword({ email, password: PASSWORD })
  if (errorLogin) throw new Error(`No se pudo iniciar sesión: ${errorLogin.message}`)

  return { userId: usuario.user.id, email, cliente }
}

describe('comprobarBloqueoTrasLogin', () => {
  it('perfil inactivo: devuelve true y audita el intento (tipo login)', async () => {
    const { userId, cliente } = await crearUsuarioInactivo('inactivo-login')

    const bloqueado = await comprobarBloqueoTrasLogin(cliente, userId)

    expect(bloqueado).toBe(true)

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('perfil_id', userId)
      .eq('tipo', 'login')
      .maybeSingle()
    expect(intento).not.toBeNull()

    await admin.auth.admin.deleteUser(userId)
  })

  it('perfil activo: devuelve false', async () => {
    const cliente = await clienteComo('entrenadorPrincipal')
    const { data: { user } } = await cliente.auth.getUser()

    const bloqueado = await comprobarBloqueoTrasLogin(cliente, user!.id)

    expect(bloqueado).toBe(false)
  })
})

describe('perfilEstaBloqueado', () => {
  it('perfil inactivo: devuelve true (sin auditar nada)', async () => {
    const { userId, cliente } = await crearUsuarioInactivo('inactivo-restablecer')

    const bloqueado = await perfilEstaBloqueado(cliente, userId)

    expect(bloqueado).toBe(true)

    await admin.auth.admin.deleteUser(userId)
  })

  it('perfil activo: devuelve false', async () => {
    const cliente = await clienteComo('entrenadorSecundario')
    const { data: { user } } = await cliente.auth.getUser()

    const bloqueado = await perfilEstaBloqueado(cliente, user!.id)

    expect(bloqueado).toBe(false)
  })
})

describe('comprobarAccesoBloqueadoPorEmail', () => {
  it('un email de un perfil inactivo se marca como bloqueado y queda auditado (tipo recuperacion_contrasena)', async () => {
    const email = `inactivo-email-${randomUUID()}@test.local`
    const { data: usuario, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    })
    if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`)
    await admin.from('perfiles').update({ activo: false }).eq('id', usuario.user.id)

    const bloqueado = await comprobarAccesoBloqueadoPorEmail(email)

    expect(bloqueado).toBe(true)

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
    const bloqueado = await comprobarAccesoBloqueadoPorEmail(USUARIOS_PRUEBA.admin.email)
    expect(bloqueado).toBe(false)
  })

  it('un email que no existe NO se marca como bloqueado (indistinguible de uno inactivo)', async () => {
    const bloqueado = await comprobarAccesoBloqueadoPorEmail(`no-existe-${randomUUID()}@test.local`)
    expect(bloqueado).toBe(false)
  })
})
