import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/deportistas/route'
import { aceptarInvitacion } from '@/lib/actions/auth'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Mismo mecanismo que tests/api/entrenadores.test.ts (issue #180) — la
// invitación de deportista (issue #250) reutiliza enviarInvitacion(), solo en
// una ruta propia porque /api/entrenadores da de alta explícitamente
// admin/entrenador, no deportista (ver su propio comentario).
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as any)

function tokenDelUltimoEmail(): string {
  const enlace = sendMail.mock.calls.at(-1)?.[0]?.text as string
  const token = /\?token=([0-9a-f]+)/.exec(enlace)?.[1]
  if (!token) throw new Error(`No se encontró ningún token en el último email enviado: ${enlace}`)
  return token
}

beforeEach(() => {
  sendMail.mockClear()
})

describe('POST /api/deportistas', () => {
  it('un admin puede invitar a un deportista', async () => {
    const email = `nuevo-deportista-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Deportista de prueba ${randomUUID()}`, email },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, activo, password_hash, personas(club_id, persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(perfil?.password_hash).toBeNull()
    expect((perfil as any)?.personas?.club_id).toBeTruthy()
    expect((perfil as any)?.personas?.persona_roles?.map((r: any) => r.rol)).toEqual(['deportista'])

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].text).toMatch(/deportista/i)
  })

  it('no se puede invitar con un email ya existente', async () => {
    const emailRepetido = `repetido-deportista-${randomUUID()}@test.local`
    limpieza.usuario(await crearPerfilDePrueba(emailRepetido, { rol: 'deportista' }))

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Deportista de prueba ${randomUUID()}`, email: emailRepetido.toUpperCase() },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) no puede invitar', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Deportista de prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { nombre: 'Deportista de prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(401)
  })

  it('invitar → fijar contraseña → la identidad resuelve solo el rol deportista (no admin ni entrenador)', async () => {
    const email = `flujo-deportista-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Deportista de prueba ${randomUUID()}`, email },
    })
    expect(response.status).toBe(200)

    const token = tokenDelUltimoEmail()
    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil?.id).toBeTruthy()

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))
    expect(resultado).toEqual({ ok: true })

    const identidad = await obtenerIdentidad(perfil!.id)
    expect(identidad?.roles).toEqual(['deportista'])
    expect(tieneRol(identidad, 'admin')).toBe(false)
    expect(tieneRol(identidad, 'entrenador')).toBe(false)
    expect(tieneRol(identidad, 'deportista')).toBe(true)
  })
})
