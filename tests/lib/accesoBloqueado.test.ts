import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  buscarCuentaParaRecuperacion,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'
import { admin, crearPerfilDePrueba, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Reemplaza a tests/api/comprobarAcceso.test.ts y
// tests/api/registrarIntentoLoginBloqueado.test.ts (techdebt #118): esa
// lógica ya no vive en rutas API llamadas por fetch desde el navegador, sino
// en estas funciones puras. Desde la techdebt #151 reciben directamente el
// `userId` (o el email) en vez de un SupabaseClient autenticado — la
// consulta va por lib/db/, no por PostgREST.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearUsuarioInactivo(prefijo: string) {
  const email = `${prefijo}-${randomUUID()}@test.local`
  const userId = limpieza.usuario(await crearPerfilDePrueba(email, { activo: false }))
  return { userId, email }
}

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { data, error } = await admin
    .from('usuarios')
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
      .eq('usuario_id', userId)
      .eq('tipo', 'login')
      .maybeSingle()
    expect(intento).not.toBeNull()
  })

  it('perfil inactivo sin email: audita el intento con su nombre de usuario', async () => {
    const { userId } = await crearUsuarioInactivo('inactivo-sin-email')
    const username = `usuario-${randomUUID()}`
    const { error } = await admin.from('usuarios').update({ email: null, username }).eq('id', userId)
    expect(error).toBeNull()

    expect(await comprobarBloqueoTrasLogin(userId)).toBe(true)

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('email')
      .eq('usuario_id', userId)
      .eq('tipo', 'login')
      .maybeSingle()
    expect(intento).toEqual({ email: username })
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
  })

  it('perfil activo: devuelve false', async () => {
    const userId = await idDe('entrenadorSecundario')

    const bloqueado = await perfilEstaBloqueado(userId)

    expect(bloqueado).toBe(false)
  })
})

describe('buscarCuentaParaRecuperacion', () => {
  it('un email de un perfil inactivo se marca como bloqueado y queda auditado (tipo recuperacion_contrasena)', async () => {
    const { userId, email } = await crearUsuarioInactivo('inactivo-email')

    const cuenta = await buscarCuentaParaRecuperacion(email)

    expect(cuenta?.bloqueado).toBe(true)

    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('usuario_id', userId)
      .eq('tipo', 'recuperacion_contrasena')
      .maybeSingle()
    expect(intento).not.toBeNull()
  })

  it('un email de un perfil activo NO se marca como bloqueado y devuelve su persona', async () => {
    const cuenta = await buscarCuentaParaRecuperacion(USUARIOS_PRUEBA.admin.email)
    expect(cuenta).toEqual({ personaId: expect.any(String), bloqueado: false })
  })

  // Feature #646: también por nombre de usuario, como el login.
  it('encuentra la cuenta por nombre de usuario, sin distinguir mayúsculas', async () => {
    const { userId } = await crearUsuarioInactivo('inactivo-usuario')
    const username = `usuario-${randomUUID()}`
    const { error } = await admin.from('usuarios').update({ email: null, username }).eq('id', userId)
    expect(error).toBeNull()

    const cuenta = await buscarCuentaParaRecuperacion(username.toUpperCase())

    expect(cuenta?.bloqueado).toBe(true)
  })

  it('un email que no existe devuelve null', async () => {
    const cuenta = await buscarCuentaParaRecuperacion(`no-existe-${randomUUID()}@test.local`)
    expect(cuenta).toBeNull()
  })

  // Bugfix #651: `_` no es comodín — no encuentra el perfil inactivo
  // `inactivo-comodin-…` ni audita un intento a su nombre.
  it('un email con `_` como comodín no encuentra el perfil que coincidiría con el patrón', async () => {
    const { userId, email } = await crearUsuarioInactivo('inactivo-comodin')

    const cuenta = await buscarCuentaParaRecuperacion(email.replace('-', '_'))

    expect(cuenta).toBeNull()
    const { data: intento } = await admin
      .from('historial_intentos_acceso_bloqueado')
      .select('tipo')
      .eq('usuario_id', userId)
      .maybeSingle()
    expect(intento).toBeNull()
  })
})
