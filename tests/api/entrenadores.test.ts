import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/entrenadores/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba } from '../setup/seedUsuarios'

// Desde la sub-issue 120.4 (issue #180) la invitación ya no pasa por
// Supabase Auth: inserta el perfil directamente y envía el email de
// invitación vía nodemailer (lib/auth/invitacion.ts) — mismo mock que
// tests/lib/entrenadoresActions.test.ts.
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as any)

beforeEach(() => {
  sendMail.mockClear()
})

describe('POST /api/entrenadores', () => {
  it('un admin puede invitar a un entrenador', async () => {
    const email = `nuevo-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin.from('perfiles').select('id, activo, password_hash').eq('email', email).maybeSingle()
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(perfil?.password_hash).toBeNull()

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)

    // limpieza: no dejar perfiles de prueba colgando en la base local
    if (perfil?.id) await borrarUsuarioDePrueba(perfil.id)
  })

  it('no se puede invitar con un email ya existente', async () => {
    const emailRepetido = `repetido-${randomUUID()}@test.local`

    const { data: existente, error } = await admin.auth.admin.createUser({
      email: emailRepetido,
      password: 'Test1234!',
      email_confirm: true,
    })
    if (error || !existente.user) throw new Error(`No se pudo crear el perfil de prueba: ${error?.message}`)

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      // mismo email con mayúsculas distintas: la comprobación es
      // case-insensitive (`ilike`)
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email: emailRepetido.toUpperCase() },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
    expect(sendMail).not.toHaveBeenCalled()

    await borrarUsuarioDePrueba(existente.user.id)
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
