import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/familias/[id]/tutores/route'
import { clienteComo } from '../setup/clienteComo'
import { construirCookieSesion, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { hashDeContrasenaDe } from '../setup/credencialesDePrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { borrarFamiliaDePrueba as borrarFamiliaYAuditoria, registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'
import { verificarContrasena } from '@/lib/auth/contrasena'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Añadir un segundo tutor a una familia ya existente (issue #303) — mismo
// mecanismo de invitación que tests/api/familias.test.ts (issue #302), pero
// sin crear una familia nueva: solo la fila en familia_tutores, siempre
// como contacto no principal.
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

beforeEach(() => {
  sendMail.mockClear()
})

async function personaIdDe(usuarioId: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return data!.persona_id
}

async function crearFamiliaDePrueba() {
  const hijoUsuarioId = await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' })
  const tutorUsuarioId = await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { rol: 'tutor' })
  const hijoPersonaId = await personaIdDe(hijoUsuarioId)
  const tutorPersonaId = await personaIdDe(tutorUsuarioId)

  const familiaId = await conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
    const id = rows[0].id
    await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [
      id,
      tutorPersonaId,
    ])
    await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [id, hijoPersonaId])
    return id
  })

  return { familiaId, tutorUsuarioId, hijoUsuarioId }
}

async function borrarFamiliaDePrueba(familiaId: string, ...usuarioIds: string[]) {
  for (const id of usuarioIds) await borrarUsuarioDePrueba(id)
  await borrarFamiliaYAuditoria(familiaId)
}

function construirPeticionTutor(body: unknown): Request {
  return new Request('http://localhost/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function invitarTutorComo(usuario: 'admin' | 'entrenadorPrincipal', familiaId: string, body: unknown) {
  const token = await clienteComo(usuario)
  return almacenCookiePeticion.run(construirCookieSesion(token), () =>
    POST(construirPeticionTutor(body), { params: Promise.resolve({ id: familiaId }) })
  )
}

describe('POST /api/familias/[id]/tutores', () => {
  it('un admin puede añadir un segundo tutor a una familia existente, sin marcarlo como contacto principal', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    const email = `segundo-tutor-${randomUUID()}@test.local`

    const response = await invitarTutorComo('admin', familiaId, { nombre: `Tutor dos ${randomUUID()}`, primerApellido: 'Prueba', email })
    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, persona_id, personas(persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    expect(perfil).not.toBeNull()
    expect(relacionUna<{ persona_roles: { rol: string }[] }>(perfil?.personas)?.persona_roles?.map((r) => r.rol)).toEqual(['tutor'])

    const { data: vinculo } = await admin
      .from('familia_tutores')
      .select('familia_id, es_contacto_principal')
      .eq('persona_id', perfil!.persona_id)
      .single()
    expect(vinculo?.familia_id).toBe(familiaId)
    expect(vinculo?.es_contacto_principal).toBe(false)

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId, perfil!.id)
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD".
  it('tutor nuevo sin email: crea la cuenta con usuario nominal (feature #144) con una contraseña temporal aleatoria y la devuelve una vez', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    limpieza.familia(familiaId)
    limpieza.usuario(tutorUsuarioId)
    limpieza.usuario(hijoUsuarioId)

    const response = await invitarTutorComo('admin', familiaId, { nombre: `Tutor dos ${randomUUID()}`, primerApellido: 'Prueba' })
    const { username } = await response.clone().json()
    expect(username).toMatch(/\.pru\d*$/)
    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, debe_cambiar_contrasena')
      .eq('username', username)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)

    expect(response.status).toBe(200)
    const { contrasenaTemporal } = await response.json()
    expect(contrasenaTemporal).toMatch(/^[A-Za-z0-9]{12}$/)
    expect(perfil?.debe_cambiar_contrasena).toBe(true)
    expect(await verificarContrasena(contrasenaTemporal, (await hashDeContrasenaDe(perfil!.id))!)).toBe(true)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('una familia inexistente devuelve 404', async () => {
    const response = await invitarTutorComo('admin', randomUUID(), {
      nombre: 'Tutor de prueba', primerApellido: 'Prueba',
      email: `otro-${randomUUID()}@test.local`,
    })

    expect(response.status).toBe(404)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) no puede añadir un tutor', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()

    const response = await invitarTutorComo('entrenadorPrincipal', familiaId, {
      nombre: 'Tutor de prueba', primerApellido: 'Prueba',
      email: `otro-${randomUUID()}@test.local`,
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId)
  })

  // Issue #304: vincular como segundo tutor a una persona ya existente en el
  // club, en vez de invitar siempre a alguien nuevo.
  it('un admin puede vincular como tutor a una persona ya existente, sin crear una segunda persona', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    const otroDeportistaUsuarioId = await crearPerfilDePrueba(`ya-deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
    const otroDeportistaPersonaId = await personaIdDe(otroDeportistaUsuarioId)

    const response = await invitarTutorComo('admin', familiaId, { personaId: otroDeportistaPersonaId })
    expect(response.status).toBe(200)
    expect(sendMail).not.toHaveBeenCalled()

    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', otroDeportistaPersonaId)
    expect(roles?.map((r) => r.rol).sort()).toEqual(['deportista', 'tutor'])

    const { data: vinculo } = await admin
      .from('familia_tutores')
      .select('familia_id, es_contacto_principal')
      .eq('persona_id', otroDeportistaPersonaId)
      .single()
    expect(vinculo?.familia_id).toBe(familiaId)
    expect(vinculo?.es_contacto_principal).toBe(false)

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId, otroDeportistaUsuarioId)
  })

  it('vincular como tutor a quien ya lo es de esa familia es rechazado', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    const tutorPersonaId = await personaIdDe(tutorUsuarioId)

    const response = await invitarTutorComo('admin', familiaId, { personaId: tutorPersonaId })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya es tutora/i)
    expect(sendMail).not.toHaveBeenCalled()

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId)
  })

  // Bugfix #1076: la misma persona no puede ser tutora de dos familias que
  // tienen al mismo hijo (padres separados: cada tutor solo en la suya).
  it('añadir como tutor a quien ya lo es de otra familia con el mismo hijo es rechazado, nombrando al hijo', async () => {
    const familiaA = await crearFamiliaDePrueba()
    limpieza.familia(familiaA.familiaId)
    limpieza.usuario(familiaA.tutorUsuarioId)
    limpieza.usuario(familiaA.hijoUsuarioId)
    const tutorPersonaId = await personaIdDe(familiaA.tutorUsuarioId)
    const hijoPersonaId = await personaIdDe(familiaA.hijoUsuarioId)
    const tutorBUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`tutor-b-${randomUUID()}@test.local`, { rol: 'tutor' }))
    const familiaBId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
      await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [
        rows[0].id,
        await personaIdDe(tutorBUsuarioId),
      ])
      await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [rows[0].id, hijoPersonaId])
      return rows[0].id
    })
    limpieza.familia(familiaBId)

    const response = await invitarTutorComo('admin', familiaBId, { personaId: tutorPersonaId })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/ya es tutor de .+ en otra familia/i)
    expect(sendMail).not.toHaveBeenCalled()
    const { data: vinculos } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', tutorPersonaId)
    expect(vinculos).toHaveLength(1)
  })

  it('añadir como tutor a quien lo es de otra familia con hijos distintos sigue permitido', async () => {
    const familiaA = await crearFamiliaDePrueba()
    limpieza.familia(familiaA.familiaId)
    limpieza.usuario(familiaA.tutorUsuarioId)
    limpieza.usuario(familiaA.hijoUsuarioId)
    const familiaB = await crearFamiliaDePrueba()
    limpieza.familia(familiaB.familiaId)
    limpieza.usuario(familiaB.tutorUsuarioId)
    limpieza.usuario(familiaB.hijoUsuarioId)

    const response = await invitarTutorComo('admin', familiaB.familiaId, { personaId: await personaIdDe(familiaA.tutorUsuarioId) })

    expect(response.status).toBe(200)
    const { data: vinculos } = await admin
      .from('familia_tutores')
      .select('familia_id')
      .eq('persona_id', await personaIdDe(familiaA.tutorUsuarioId))
    expect(vinculos).toHaveLength(2)
  })

  // Issue #387: el admin quedó desactivado tras vincularse como tutor de una
  // familia que después se desactivó (alternarActivoFamilia desactiva en
  // cascada a todos sus tutores). Ni por personaId ni por email libre debe
  // poder vincularse una persona con rol admin como tutor.
  it('vincular como tutor a una persona con rol admin es rechazado (issue #387)', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    const otroAdminUsuarioId = await crearPerfilDePrueba(`otro-admin-${randomUUID()}@test.local`, { rol: 'admin' })
    const otroAdminPersonaId = await personaIdDe(otroAdminUsuarioId)

    const response = await invitarTutorComo('admin', familiaId, { personaId: otroAdminPersonaId })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/restringido/i)
    expect(sendMail).not.toHaveBeenCalled()

    const { data: vinculo } = await admin
      .from('familia_tutores')
      .select('id')
      .eq('persona_id', otroAdminPersonaId)
      .maybeSingle()
    expect(vinculo).toBeNull()

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId, otroAdminUsuarioId)
  })

  it('añadir un tutor con el email de una persona admin es rechazado (issue #387)', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()
    const emailAdmin = `otro-admin-${randomUUID()}@test.local`
    const otroAdminUsuarioId = await crearPerfilDePrueba(emailAdmin, { rol: 'admin' })

    const response = await invitarTutorComo('admin', familiaId, { nombre: 'Cualquiera', primerApellido: 'Prueba', email: emailAdmin })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/restringido/i)
    expect(sendMail).not.toHaveBeenCalled()

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId, otroAdminUsuarioId)
  })

  it('sin sesión no se puede añadir un tutor', async () => {
    const { familiaId, tutorUsuarioId, hijoUsuarioId } = await crearFamiliaDePrueba()

    const response = await peticionSinSesion(
      (request) => POST(request, { params: Promise.resolve({ id: familiaId }) }),
      { method: 'POST', body: { nombre: 'Tutor de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local` } }
    )

    expect(response.status).toBe(401)

    await borrarFamiliaDePrueba(familiaId, tutorUsuarioId, hijoUsuarioId)
  })
})
