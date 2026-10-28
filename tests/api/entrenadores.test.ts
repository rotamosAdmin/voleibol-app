import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/entrenadores/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { hashDeContrasenaDe } from '../setup/credencialesDePrueba'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { EMAILS_HOSTILES } from '../setup/emailsHostiles'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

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
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

beforeEach(() => {
  sendMail.mockClear()
})

describe('POST /api/entrenadores', () => {
  // Techdebt #1037: una dirección «doble» no se guarda ni recibe invitación.
  it.each(EMAILS_HOSTILES)('rechaza el email %j sin crear la cuenta ni enviar nada', async (email) => {
    const nombre = `Entrenador hostil ${randomUUID()}`
    const response = await peticionComo('admin', POST, { method: 'POST', body: { nombre, primerApellido: 'Prueba', email } })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/correo electrónico válido/i)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombre)
    expect(data).toEqual([])
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un admin puede invitar a un entrenador', async () => {
    const email = `nuevo-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, primerApellido: 'Prueba', email },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, activo, username, personas(club_id)')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(await hashDeContrasenaDe(perfil!.id)).toBeNull()
    expect(relacionUna<{ club_id: string | null }>(perfil?.personas)?.club_id).toBeTruthy()
    // Feature #144: también con email lleva usuario nominal.
    expect(perfil?.username).toMatch(/\.pru\d*$/)
    // Con email no hay contraseña temporal: la fija la persona con la invitación.
    expect((await response.json()).contrasenaTemporal).toBeNull()

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD". Feature
  // #144: sin email, la cuenta lleva solo el usuario nominal que calcula la
  // base de datos y la respuesta lo devuelve.
  it('sin email: crea la cuenta con usuario nominal y una contraseña temporal aleatoria, y devuelve las dos una vez', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, primerApellido: 'Pérez', segundoApellido: 'Gómez' },
    })
    const { contrasenaTemporal, username } = await response.json()
    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, email, debe_cambiar_contrasena')
      .eq('username', username)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)

    expect(response.status).toBe(200)
    expect(username).toMatch(/^entrenadordeprueba[a-z]*\.pergom\d*$/)
    expect(contrasenaTemporal).toMatch(/^[A-Za-z0-9]{12}$/)
    expect(perfil).toMatchObject({ email: null, debe_cambiar_contrasena: true })
    expect(await verificarContrasena(contrasenaTemporal, (await hashDeContrasenaDe(perfil!.id))!)).toBe(true)
    expect(await verificarContrasena('PASSWORD', (await hashDeContrasenaDe(perfil!.id))!)).toBe(false)
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Feature #577 (art. 13 RGPD): la invitación lleva la primera capa de la
  // política vigente (textos_legales) y el enlace a la página completa.
  it('el email de invitación incluye la información básica de privacidad y el enlace a la política', async () => {
    const email = `nuevo-privacidad-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, primerApellido: 'Prueba', email },
    })
    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)

    expect(response.status).toBe(200)
    const { text, html } = sendMail.mock.calls[0][0]
    expect(text).toContain('Información básica sobre protección de datos')
    expect(text).toMatch(/Responsable: Club Voleibol Collado Villalba .*CIF G80696065/)
    expect(text).toContain('https://club.test/privacidad')
    expect(html).toContain('href="https://club.test/privacidad"')
    expect(html).not.toContain('**')
  })

  it('un admin puede invitar a otro admin (rol: "admin")', async () => {
    const email = `nuevo-admin-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Admin de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, rol: 'admin' },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, personas(persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(relacionUna<{ persona_roles: { rol: string }[] }>(perfil?.personas)?.persona_roles?.map((r) => r.rol)).toEqual(['admin'])

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].text).toMatch(/administrador/i)
  })

  it('rechaza un rol que no sea "admin" ni "entrenador"', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Alguien', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, rol: 'superadmin' },
    })

    expect(response.status).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) tampoco puede invitar a otro admin', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Admin de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local`, rol: 'admin' },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Feature #581: la secretaria gestiona Personas (da de alta entrenadores)
  // pero no da de alta administración (admin ni secretaria).
  it('una secretaria puede invitar a un entrenador', async () => {
    const email = `nuevo-secretaria-${randomUUID()}@test.local`
    const response = await peticionComo('secretaria', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, primerApellido: 'Prueba', email },
    })

    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    expect(perfil).not.toBeNull()
  })

  it.each(['admin', 'secretaria', 'director_tecnico', 'responsable_material'])('una secretaria NO puede dar de alta el rol "%s"', async (rol) => {
    const email = `otro-${randomUUID()}@test.local`
    const response = await peticionComo('secretaria', POST, {
      method: 'POST',
      body: { nombre: `Persona de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, rol },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()
    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    expect(perfil).toBeNull()
  })

  it('un admin puede dar de alta a una secretaria', async () => {
    const email = `nueva-secretaria-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Secretaria de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, rol: 'secretaria' },
    })

    const { data: perfil } = await admin.from('usuarios').select('id, persona_id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', perfil!.persona_id)
    expect(roles?.map((r) => r.rol)).toEqual(['secretaria'])
    expect(sendMail.mock.calls[0][0].text).toMatch(/secretario\/a/)
  })

  // Feature #604.
  it('un admin puede dar de alta a un responsable de material', async () => {
    const email = `nuevo-material-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Responsable de material de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, rol: 'responsable_material' },
    })

    const { data: perfil } = await admin.from('usuarios').select('id, persona_id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', perfil!.persona_id)
    expect(roles?.map((r) => r.rol)).toEqual(['responsable_material'])
    expect(sendMail.mock.calls[0][0].text).toMatch(/responsable de material/)
  })

  // Feature #603.
  it('un admin puede dar de alta a un director técnico', async () => {
    const email = `nuevo-director-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Director técnico de prueba ${randomUUID()}`, primerApellido: 'Prueba', email, rol: 'director_tecnico' },
    })

    const { data: perfil } = await admin.from('usuarios').select('id, persona_id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', perfil!.persona_id)
    expect(roles?.map((r) => r.rol)).toEqual(['director_tecnico'])
    expect(sendMail.mock.calls[0][0].text).toMatch(/director\/a técnico\/a/)
  })

  it('no se puede invitar con un email ya existente', async () => {
    const emailRepetido = `repetido-${randomUUID()}@test.local`
    limpieza.usuario(await crearPerfilDePrueba(emailRepetido))

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      // mismo email con mayúsculas distintas: la comprobación es
      // case-insensitive (`lower() = lower()`)
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, primerApellido: 'Prueba', email: emailRepetido.toUpperCase() },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) NO puede invitar', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Entrenador de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(403)
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { nombre: 'Entrenador de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(401)
  })

  // Feature #144: el nombre ya no es único — dos personas pueden llamarse igual.
  it('se puede invitar a alguien con el mismo nombre y apellidos que otra persona', async () => {
    const nombreRepetido = `Nombre repetido ${randomUUID()}`
    const emails = [`homonimo-1-${randomUUID()}@test.local`, `homonimo-2-${randomUUID()}@test.local`]

    for (const email of emails) {
      const response = await peticionComo('admin', POST, {
        method: 'POST',
        body: { nombre: nombreRepetido, primerApellido: 'Prueba', email },
      })
      const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
      if (perfil?.id) limpieza.usuario(perfil.id)
      expect(response.status).toBe(200)
    }
  })

  it('sin primer apellido no se puede invitar', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('El primer apellido es obligatorio')
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Bugfix #651: `_` no es comodín — `a_b@…` no es un duplicado de `a.b@…`
  // (con `ilike` la invitación se rechazaba), ni lo es un nombre con `_`.
  it('un email o nombre con `_` no se toma por duplicado del que coincidiría con el patrón', async () => {
    const sufijo = randomUUID()
    limpieza.usuario(await crearPerfilDePrueba(`comodin.${sufijo}@test.local`, { nombre: `Comodin.${sufijo}` }))

    const email = `comodin_${sufijo}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Comodin_${sufijo}`, primerApellido: 'Prueba', email },
    })

    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    expect(perfil).not.toBeNull()
  })
})
