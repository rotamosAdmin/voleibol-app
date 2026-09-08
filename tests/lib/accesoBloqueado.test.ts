import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  comprobarAccesoBloqueadoPorEmail,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'
import { admin, borrarUsuarioDePrueba, USUARIOS_PRUEBA } from '../setup/seedUsuarios'

// Reemplaza a tests/api/comprobarAcceso.test.ts y
// tests/api/registrarIntentoLoginBloqueado.test.ts (techdebt #118): esa
// lógica ya no vive en rutas API llamadas por fetch desde el navegador, sino
// en estas funciones puras. Desde la techdebt #151 reciben directamente el
// `userId` (o el email) en vez de un SupabaseClient autenticado — la
// consulta va por lib/db/, no por PostgREST.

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

  return { userId: usuario.user.id, email }
}

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { data, error } = await admin
    .from('perfiles')
    .select('id')
    .eq('email', USUARIOS_PRUEBA[usuario].email)
    .single()
  if (error || !data) throw new Error(`No se pudo resolver el id de "${usuario}": ${error?.message}`)
  return data.id
}

describe('comprobarBloqueoTrasLogin', () => {
  it('perfil inactivo: devuelve true y audita el intento (tipo login)', async () => {
    const { userId } = await crearUsuarioInactivo('inactivo-login')

    const bloqueado = await comprobarBloqueoTrasLogin(userId)

    expect(bloqueado).toBe(true)

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('perfil_id', userId)
      .eq('tipo', 'login')
      .maybeSingle()
    expect(intento).not.toBeNull()

    await borrarUsuarioDePrueba(userId)
  })

  it('perfil activo: devuelve false', async () => {
    const userId = await idDe('entrenadorPrincipal')

    const bloqueado = await comprobarBloqueoTrasLogin(userId)

    expect(bloqueado).toBe(false)
  })
})

describe('perfilEstaBloqueado', () => {
  it('perfil inactivo: devuelve true (sin auditar nada)', async () => {
    const { userId } = await crearUsuarioInactivo('inactivo-restablecer')

    const bloqueado = await perfilEstaBloqueado(userId)

    expect(bloqueado).toBe(true)

    await borrarUsuarioDePrueba(userId)
  })

  it('perfil activo: devuelve false', async () => {
    const userId = await idDe('entrenadorSecundario')

    const bloqueado = await perfilEstaBloqueado(userId)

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

    await borrarUsuarioDePrueba(usuario.user.id)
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
