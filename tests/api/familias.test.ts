import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/familias/route'
import { aceptarInvitacion } from '@/lib/actions/auth'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'

// Mismo mecanismo que tests/api/jugadores.test.ts (issue #250) — la
// invitación de familia (issue #251) reutiliza enviarInvitacion(), en ruta
// propia porque además de persona + usuario + persona_roles hay que
// vincular uno o varios jugadores ya existentes en familiares_jugador.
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

describe('POST /api/familias', () => {
  it('un admin puede invitar a una familia vinculando a dos jugadores existentes', async () => {
    const jugadorAId = await crearPerfilDePrueba(`hijo-a-${randomUUID()}@test.local`, { rol: 'jugador' })
    const jugadorBId = await crearPerfilDePrueba(`hijo-b-${randomUUID()}@test.local`, { rol: 'jugador' })
    const { data: personaA } = await admin.from('usuarios').select('persona_id').eq('id', jugadorAId).single()
    const { data: personaB } = await admin.from('usuarios').select('persona_id').eq('id', jugadorBId).single()

    const email = `nueva-familia-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: {
        nombre: `Familia de prueba ${randomUUID()}`,
        email,
        jugadorIds: [personaA!.persona_id, personaB!.persona_id],
      },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, persona_id, activo, password_hash, personas(club_id, persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(perfil?.password_hash).toBeNull()
    expect((perfil as any)?.personas?.persona_roles?.map((r: any) => r.rol)).toEqual(['tutor'])

    const { data: tutorLink } = await admin
      .from('familia_tutores')
      .select('familia_id, es_contacto_principal')
      .eq('persona_id', perfil!.persona_id)
      .single()
    expect(tutorLink?.es_contacto_principal).toBe(true)

    const { data: vinculos } = await admin
      .from('familiares_jugador')
      .select('persona_jugador_id')
      .eq('familia_id', tutorLink!.familia_id)
    expect(vinculos?.map((v) => v.persona_jugador_id).sort()).toEqual(
      [personaA!.persona_id, personaB!.persona_id].sort()
    )

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].text).toMatch(/tutor/i)

    if (perfil?.id) await borrarUsuarioDePrueba(perfil.id)
    await borrarUsuarioDePrueba(jugadorAId)
    await borrarUsuarioDePrueba(jugadorBId)
  })

  it('sin ningún jugador seleccionado no se puede invitar', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', email: `otro-${randomUUID()}@test.local`, jugadorIds: [] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/al menos un jugador/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un jugadorId que no corresponde a un jugador real es rechazado', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', email: `otro-${randomUUID()}@test.local`, jugadorIds: [randomUUID()] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/no es válido/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) no puede invitar', async () => {
    const jugadorId = await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'jugador' })
    const { data: persona } = await admin.from('usuarios').select('persona_id').eq('id', jugadorId).single()

    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', email: `otro-${randomUUID()}@test.local`, jugadorIds: [persona!.persona_id] },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()

    await borrarUsuarioDePrueba(jugadorId)
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', email: `otro-${randomUUID()}@test.local`, jugadorIds: [randomUUID()] },
    })

    expect(response.status).toBe(401)
  })

  it('invitar → fijar contraseña → la identidad resuelve solo el rol tutor (no admin ni jugador)', async () => {
    const jugadorId = await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'jugador' })
    const { data: persona } = await admin.from('usuarios').select('persona_id').eq('id', jugadorId).single()

    const email = `flujo-familia-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Familia de prueba ${randomUUID()}`, email, jugadorIds: [persona!.persona_id] },
    })
    expect(response.status).toBe(200)

    const token = tokenDelUltimoEmail()
    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    expect(perfil?.id).toBeTruthy()

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))
    expect(resultado).toEqual({ ok: true })

    const identidad = await obtenerIdentidad(perfil!.id)
    expect(identidad?.roles).toEqual(['tutor'])
    expect(tieneRol(identidad, 'admin')).toBe(false)
    expect(tieneRol(identidad, 'jugador')).toBe(false)
    expect(tieneRol(identidad, 'tutor')).toBe(true)

    await borrarUsuarioDePrueba(perfil!.id)
    await borrarUsuarioDePrueba(jugadorId)
  })
})
