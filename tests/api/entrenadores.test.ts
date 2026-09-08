import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/entrenadores/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba } from '../setup/seedUsuarios'

describe('POST /api/entrenadores', () => {
  it('un admin puede invitar a un entrenador', async () => {
    const email = `nuevo-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin.from('perfiles').select('id').eq('email', email).maybeSingle()
    expect(perfil).not.toBeNull()

    // limpieza: no dejar usuarios de prueba colgando en Supabase local
    if (perfil?.id) await borrarUsuarioDePrueba(perfil.id)
  })

  it('un entrenador (no admin) NO puede invitar', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Entrenador de prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(403)
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { nombre: 'Entrenador de prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(401)
  })

  it('no se puede invitar con un nombre ya existente', async () => {
    const nombreRepetido = `Nombre repetido ${randomUUID()}`

    // Perfil ya existente con ese nombre, creado directamente (no importa
    // cómo llegó a existir — la ruta comprueba el nombre en `perfiles`,
    // no si vino de una invitación previa).
    const { data: existente, error } = await admin.auth.admin.createUser({
      email: `ya-existe-${randomUUID()}@test.local`,
      password: 'Test1234!',
      email_confirm: true,
    })
    if (error || !existente.user) throw new Error(`No se pudo crear el perfil de prueba: ${error?.message}`)
    await admin.from('perfiles').update({ nombre: nombreRepetido }).eq('id', existente.user.id)

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      // mismo nombre, con mayúsculas/espacios distintos: la comprobación es
      // case-insensitive (`ilike`) y recorta espacios (`.trim()`)
      body: { nombre: `  ${nombreRepetido.toUpperCase()}  `, email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)

    await borrarUsuarioDePrueba(existente.user.id)
  })
})
