import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/familias/route'
import { aceptarInvitacion } from '@/lib/actions/auth'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { hashDeContrasenaDe } from '../setup/credencialesDePrueba'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { relacionUna } from '../setup/relacionUna'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { EMAILS_HOSTILES } from '../setup/emailsHostiles'

// Las familias que crea la API y las personas sin usuario se registran justo
// tras crearlas/detectarlas, antes de cualquier `expect()` que pueda
// interrumpir el test.
const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Mismo mecanismo que tests/api/deportistas.test.ts (issue #250) — la
// invitación de familia (issue #251) reutiliza enviarInvitacion(), en ruta
// propia porque además de persona + usuario + persona_roles hay que
// vincular uno o varios deportistas ya existentes en familiares_deportista.
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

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
  // Techdebt #1037: una dirección «doble» no se guarda ni recibe invitación.
  it.each(EMAILS_HOSTILES)('rechaza el email %j del tutor sin crear nada ni enviar nada', async (email) => {
    const nombre = `Familia hostil ${randomUUID()}`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre, primerApellido: 'Prueba', email, deportistaIds: [randomUUID()] },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/correo electrónico válido/i)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombre)
    expect(data).toEqual([])
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un admin puede invitar a una familia vinculando a dos deportistas existentes', async () => {
    const deportistaAId = limpieza.usuario(await crearPerfilDePrueba(`hijo-a-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const deportistaBId = limpieza.usuario(await crearPerfilDePrueba(`hijo-b-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: personaA } = await admin.from('usuarios').select('persona_id').eq('id', deportistaAId).single()
    const { data: personaB } = await admin.from('usuarios').select('persona_id').eq('id', deportistaBId).single()

    const email = `nueva-familia-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: {
        nombre: `Familia de prueba ${randomUUID()}`, primerApellido: 'Prueba',
        email,
        deportistaIds: [personaA!.persona_id, personaB!.persona_id],
      },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, persona_id, activo, personas(club_id, persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(await hashDeContrasenaDe(perfil!.id)).toBeNull()
    expect(relacionUna<{ persona_roles: { rol: string }[] }>(perfil?.personas)?.persona_roles?.map((r) => r.rol)).toEqual(['tutor'])

    const { data: tutorLink } = await admin
      .from('familia_tutores')
      .select('familia_id, es_contacto_principal')
      .eq('persona_id', perfil!.persona_id)
      .single()
    if (tutorLink?.familia_id) limpieza.familia(tutorLink.familia_id)
    expect(tutorLink?.es_contacto_principal).toBe(true)

    const { data: vinculos } = await admin
      .from('familiares_deportista')
      .select('persona_deportista_id')
      .eq('familia_id', tutorLink!.familia_id)
    expect(vinculos?.map((v) => v.persona_deportista_id).sort()).toEqual(
      [personaA!.persona_id, personaB!.persona_id].sort()
    )

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].text).toMatch(/tutor/i)
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD".
  it('tutor sin email: crea la cuenta con usuario nominal (feature #144) con una contraseña temporal aleatoria y la devuelve una vez', async () => {
    const hijoId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: hijo } = await admin.from('usuarios').select('persona_id').eq('id', hijoId).single()

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Familia de prueba ${randomUUID()}`, primerApellido: 'Prueba', deportistaIds: [hijo!.persona_id] },
    })
    const { username } = await response.clone().json()
    expect(username).toMatch(/\.pru\d*$/)
    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, persona_id, debe_cambiar_contrasena')
      .eq('username', username)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    if (perfil?.persona_id) {
      const { data: tutorLink } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', perfil.persona_id).maybeSingle()
      if (tutorLink?.familia_id) limpieza.familia(tutorLink.familia_id)
    }

    expect(response.status).toBe(200)
    const { contrasenaTemporal } = await response.json()
    expect(contrasenaTemporal).toMatch(/^[A-Za-z0-9]{12}$/)
    expect(perfil?.debe_cambiar_contrasena).toBe(true)
    expect(await verificarContrasena(contrasenaTemporal, (await hashDeContrasenaDe(perfil!.id))!)).toBe(true)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('sin ningún deportista seleccionado no se puede invitar', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, deportistaIds: [] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/al menos un deportista/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un deportistaId que no corresponde a un deportista real es rechazado', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, deportistaIds: [randomUUID()] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/no es válido/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) no puede invitar', async () => {
    const deportistaId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: persona } = await admin.from('usuarios').select('persona_id').eq('id', deportistaId).single()

    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, deportistaIds: [persona!.persona_id] },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { nombre: 'Familia de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, deportistaIds: [randomUUID()] },
    })

    expect(response.status).toBe(401)
  })

  it('invitar → fijar contraseña → la identidad resuelve solo el rol tutor (no admin ni deportista)', async () => {
    const deportistaId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: persona } = await admin.from('usuarios').select('persona_id').eq('id', deportistaId).single()

    const email = `flujo-familia-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Familia de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, deportistaIds: [persona!.persona_id] },
    })
    expect(response.status).toBe(200)

    const token = tokenDelUltimoEmail()
    const { data: perfil } = await admin.from('usuarios').select('id, persona_id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil?.id).toBeTruthy()
    const { data: tutorLink } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', perfil!.persona_id).maybeSingle()
    if (tutorLink?.familia_id) limpieza.familia(tutorLink.familia_id)

    const resultado = await almacenCookiePeticion.run('', () => aceptarInvitacion(token, 'NuevaClave1234!'))
    expect(resultado).toEqual({ ok: true })

    const identidad = await obtenerIdentidad(perfil!.id)
    expect(identidad?.roles).toEqual(['tutor'])
    expect(tieneRol(identidad, 'admin')).toBe(false)
    expect(tieneRol(identidad, 'deportista')).toBe(false)
    expect(tieneRol(identidad, 'tutor')).toBe(true)
  })

  // Issue #304: vincular como tutor a una persona ya existente (p. ej. un
  // deportista) en vez de invitar siempre a alguien nuevo, conservando su
  // usuario/login actual.
  it('un admin puede vincular como tutor a un deportista ya existente, sin crear una segunda persona', async () => {
    const deportistaUsuarioId = limpieza.usuario(
      await crearPerfilDePrueba(`ya-deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
    )
    const hijoUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: deportistaPersona } = await admin.from('usuarios').select('persona_id').eq('id', deportistaUsuarioId).single()
    const { data: hijoPersona } = await admin.from('usuarios').select('persona_id').eq('id', hijoUsuarioId).single()

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId: deportistaPersona!.persona_id, deportistaIds: [hijoPersona!.persona_id] },
    })

    expect(response.status).toBe(200)
    expect(sendMail).not.toHaveBeenCalled()

    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', deportistaPersona!.persona_id)
    expect(roles?.map((r) => r.rol).sort()).toEqual(['deportista', 'tutor'])

    const { data: tutorLink } = await admin
      .from('familia_tutores')
      .select('familia_id, es_contacto_principal')
      .eq('persona_id', deportistaPersona!.persona_id)
      .single()
    if (tutorLink?.familia_id) limpieza.familia(tutorLink.familia_id)
    expect(tutorLink?.es_contacto_principal).toBe(true)
  })

  // Bugfix #1076: un tutor puede serlo de varias familias, pero cada una con
  // hijos distintos; dos tutores distintos sí pueden compartir hijo.
  describe('tutor con hijos repetidos en otra familia (bugfix #1076)', () => {
    async function personaDe(email: string, rol: 'deportista' | 'tutor'): Promise<string> {
      const usuarioId = limpieza.usuario(await crearPerfilDePrueba(email, { rol }))
      const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
      return data!.persona_id
    }

    async function crearFamilia(personaId: string, deportistaIds: string[]) {
      const response = await peticionComo('admin', POST, { method: 'POST', body: { personaId, deportistaIds } })
      const { data } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', personaId)
      for (const fila of data ?? []) limpieza.familia(fila.familia_id)
      return response
    }

    it('rechaza una segunda familia del mismo tutor con el mismo hijo, nombrándolo, y no crea nada', async () => {
      const tutorId = await personaDe(`tutor-${randomUUID()}@test.local`, 'tutor')
      const hijoId = await personaDe(`hijo-${randomUUID()}@test.local`, 'deportista')
      expect((await crearFamilia(tutorId, [hijoId])).status).toBe(200)

      const { count: familiasAntes } = await admin.from('familias').select('id', { count: 'exact', head: true })
      const response = await crearFamilia(tutorId, [hijoId])

      expect(response.status).toBe(400)
      expect((await response.json()).error).toMatch(/ya es tutor de .+ en otra familia/i)
      const { count: familiasDespues } = await admin.from('familias').select('id', { count: 'exact', head: true })
      expect(familiasDespues).toBe(familiasAntes)
      const { data: vinculos } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', tutorId)
      expect(vinculos).toHaveLength(1)
    })

    it('rechaza la familia si solo uno de varios hijos ya lo tutela en otra', async () => {
      const tutorId = await personaDe(`tutor-${randomUUID()}@test.local`, 'tutor')
      const hijoAId = await personaDe(`hijo-a-${randomUUID()}@test.local`, 'deportista')
      const hijoBId = await personaDe(`hijo-b-${randomUUID()}@test.local`, 'deportista')
      expect((await crearFamilia(tutorId, [hijoAId])).status).toBe(200)

      const response = await crearFamilia(tutorId, [hijoBId, hijoAId])

      expect(response.status).toBe(400)
      const { data: vinculos } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', tutorId)
      expect(vinculos).toHaveLength(1)
    })

    it('permite a una persona ser tutora de dos familias con hijos distintos', async () => {
      const tutorId = await personaDe(`tutor-${randomUUID()}@test.local`, 'tutor')
      const hijoAId = await personaDe(`hijo-a-${randomUUID()}@test.local`, 'deportista')
      const hijoBId = await personaDe(`hijo-b-${randomUUID()}@test.local`, 'deportista')

      expect((await crearFamilia(tutorId, [hijoAId])).status).toBe(200)
      expect((await crearFamilia(tutorId, [hijoBId])).status).toBe(200)

      const { data: vinculos } = await admin.from('familia_tutores').select('familia_id').eq('persona_id', tutorId)
      expect(vinculos).toHaveLength(2)
    })

    it('permite que dos tutores distintos tengan al mismo hijo en familias distintas', async () => {
      const tutorAId = await personaDe(`tutor-a-${randomUUID()}@test.local`, 'tutor')
      const tutorBId = await personaDe(`tutor-b-${randomUUID()}@test.local`, 'tutor')
      const hijoId = await personaDe(`hijo-${randomUUID()}@test.local`, 'deportista')

      expect((await crearFamilia(tutorAId, [hijoId])).status).toBe(200)
      expect((await crearFamilia(tutorBId, [hijoId])).status).toBe(200)
    })
  })

  it('vincular como tutor a una persona sin usuario propio es rechazado', async () => {
    const hijoUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: hijoPersona } = await admin.from('usuarios').select('persona_id').eq('id', hijoUsuarioId).single()

    const personaSinUsuarioId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
        [`Sin usuario ${randomUUID()}`]
      )
      return rows[0].id
    })
    limpieza.persona(personaSinUsuarioId)

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId: personaSinUsuarioId, deportistaIds: [hijoPersona!.persona_id] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/no tiene aún acceso|todavía no tiene acceso/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Issue #387: el admin quedó desactivado tras vincularse como tutor de una
  // familia que después se desactivó (alternarActivoFamilia desactiva en
  // cascada a todos sus tutores). Ni por personaId ni por email libre debe
  // poder vincularse/crearse una persona con rol admin como tutor.
  it('vincular como tutor a una persona con rol admin es rechazado (issue #387)', async () => {
    const hijoUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: hijoPersona } = await admin.from('usuarios').select('persona_id').eq('id', hijoUsuarioId).single()
    const otroAdminUsuarioId = limpieza.usuario(
      await crearPerfilDePrueba(`otro-admin-${randomUUID()}@test.local`, { rol: 'admin' })
    )
    const { data: otroAdminPersona } = await admin.from('usuarios').select('persona_id').eq('id', otroAdminUsuarioId).single()

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId: otroAdminPersona!.persona_id, deportistaIds: [hijoPersona!.persona_id] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/restringido/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('invitar con el email de una persona admin es rechazado (issue #387)', async () => {
    const hijoUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: hijoPersona } = await admin.from('usuarios').select('persona_id').eq('id', hijoUsuarioId).single()
    const emailAdmin = `otro-admin-${randomUUID()}@test.local`
    limpieza.usuario(await crearPerfilDePrueba(emailAdmin, { rol: 'admin' }))

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Cualquiera', primerApellido: 'Prueba', email: emailAdmin, deportistaIds: [hijoPersona!.persona_id] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/restringido/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('vincular como tutor a una persona que ya no existe es rechazado', async () => {
    const hijoUsuarioId = limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { rol: 'deportista' }))
    const { data: hijoPersona } = await admin.from('usuarios').select('persona_id').eq('id', hijoUsuarioId).single()

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId: randomUUID(), deportistaIds: [hijoPersona!.persona_id] },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya no existe/i)
  })
})
