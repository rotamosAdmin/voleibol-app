import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/entrenadores/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { verificarContrasena } from '@/lib/auth/contrasena'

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

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, activo, password_hash, personas(club_id)')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(perfil?.password_hash).toBeNull()
    expect((perfil as any)?.personas?.club_id).toBeTruthy()
    // Con email no hay contraseña temporal: la fija la persona con la invitación.
    expect((await response.json()).contrasenaTemporal).toBeNull()

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD".
  it('solo con usuario: crea la cuenta con una contraseña temporal aleatoria y la devuelve una vez', async () => {
    const username = `ent${randomUUID().slice(0, 8)}`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, metodo: 'usuario', username },
    })
    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, email, password_hash, debe_cambiar_contrasena')
      .eq('username', username)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)

    expect(response.status).toBe(200)
    const { contrasenaTemporal } = await response.json()
    expect(contrasenaTemporal).toMatch(/^[A-Za-z0-9]{12}$/)
    expect(perfil).toMatchObject({ email: null, debe_cambiar_contrasena: true })
    expect(verificarContrasena(contrasenaTemporal, perfil!.password_hash!)).toBe(true)
    expect(verificarContrasena('PASSWORD', perfil!.password_hash!)).toBe(false)
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Feature #577 (art. 13 RGPD): la invitación lleva la primera capa de la
  // política vigente (textos_legales) y el enlace a la página completa.
  it('el email de invitación incluye la información básica de privacidad y el enlace a la política', async () => {
    const email = `nuevo-privacidad-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email },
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
      body: { nombre: `Admin de prueba ${randomUUID()}`, email, rol: 'admin' },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, personas(persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect((perfil as any)?.personas?.persona_roles?.map((r: any) => r.rol)).toEqual(['admin'])

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].text).toMatch(/administrador/i)
  })

  it('rechaza un rol que no sea "admin" ni "entrenador"', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: 'Alguien', email: `otro-${randomUUID()}@test.local`, rol: 'superadmin' },
    })

    expect(response.status).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) tampoco puede invitar a otro admin', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { nombre: 'Admin de prueba', email: `otro-${randomUUID()}@test.local`, rol: 'admin' },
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
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email },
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
      body: { nombre: `Persona de prueba ${randomUUID()}`, email, rol },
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
      body: { nombre: `Secretaria de prueba ${randomUUID()}`, email, rol: 'secretaria' },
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
      body: { nombre: `Responsable de material de prueba ${randomUUID()}`, email, rol: 'responsable_material' },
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
      body: { nombre: `Director técnico de prueba ${randomUUID()}`, email, rol: 'director_tecnico' },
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
      body: { nombre: `Entrenador de prueba ${randomUUID()}`, email: emailRepetido.toUpperCase() },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
    expect(sendMail).not.toHaveBeenCalled()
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
    // cómo llegó a existir — la ruta comprueba el nombre en `personas`,
    // no si vino de una invitación previa).
    limpieza.usuario(await crearPerfilDePrueba(`ya-existe-${randomUUID()}@test.local`, { nombre: nombreRepetido }))

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      // mismo nombre, con mayúsculas/espacios distintos: la comprobación es
      // case-insensitive (`lower() = lower()`) y recorta espacios (`.trim()`)
      body: { nombre: `  ${nombreRepetido.toUpperCase()}  `, email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
  })

  // Bugfix #651: `_` no es comodín — `a_b@…` no es un duplicado de `a.b@…`
  // (con `ilike` la invitación se rechazaba), ni lo es un nombre con `_`.
  it('un email o nombre con `_` no se toma por duplicado del que coincidiría con el patrón', async () => {
    const sufijo = randomUUID()
    limpieza.usuario(await crearPerfilDePrueba(`comodin.${sufijo}@test.local`, { nombre: `Comodin.${sufijo}` }))

    const email = `comodin_${sufijo}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Comodin_${sufijo}`, email },
    })

    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    expect(perfil).not.toBeNull()
  })
})
