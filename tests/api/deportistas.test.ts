import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/deportistas/route'
import { aceptarInvitacion } from '@/lib/actions/auth'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { hashDeContrasenaDe } from '../setup/credencialesDePrueba'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { EMAILS_HOSTILES } from '../setup/emailsHostiles'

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

// Feature #579: la cuenta es opcional y exige 14 años cumplidos.
const CON_CUENTA = { fechaNacimiento: '2000', crearCuenta: true }

async function altaSinCuenta(fechaNacimiento: string): Promise<string> {
  const response = await peticionComo('admin', POST, {
    method: 'POST',
    body: { nombre: `Deportista sin cuenta ${randomUUID()}`, primerApellido: 'Prueba', fechaNacimiento },
  })
  expect(response.status).toBe(200)
  const { personaId } = await response.json()
  return limpieza.persona(personaId)
}

describe('POST /api/deportistas', () => {
  it('un admin puede invitar a un deportista', async () => {
    const email = `nuevo-deportista-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: `Deportista de prueba ${randomUUID()}`, primerApellido: 'Prueba', email },
    })

    expect(response.status).toBe(200)

    const { data: perfil } = await admin
      .from('usuarios')
      .select('id, activo, personas(club_id, persona_roles(rol))')
      .eq('email', email)
      .maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(perfil).not.toBeNull()
    expect(perfil?.activo).toBe(true)
    expect(await hashDeContrasenaDe(perfil!.id)).toBeNull()
    expect(relacionUna<{ club_id: string | null }>(perfil?.personas)?.club_id).toBeTruthy()
    expect(relacionUna<{ persona_roles: { rol: string }[] }>(perfil?.personas)?.persona_roles?.map((r) => r.rol)).toEqual(['deportista'])

    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
    expect(sendMail.mock.calls[0][0].text).toMatch(/deportista/i)
  })

  // Techdebt #1037: una dirección «doble» no se guarda ni recibe invitación.
  it.each(EMAILS_HOSTILES)('rechaza el email %j sin crear al deportista ni enviar nada', async (email) => {
    const nombre = `Deportista hostil ${randomUUID()}`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre, primerApellido: 'Prueba', email },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/correo electrónico válido/i)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombre)
    expect(data).toEqual([])
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('no se puede invitar con un email ya existente', async () => {
    const emailRepetido = `repetido-deportista-${randomUUID()}@test.local`
    limpieza.usuario(await crearPerfilDePrueba(emailRepetido, { rol: 'deportista' }))

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: `Deportista de prueba ${randomUUID()}`, primerApellido: 'Prueba', email: emailRepetido.toUpperCase() },
    })

    expect(response.status).toBe(400)
    const cuerpo = await response.json()
    expect(cuerpo.error).toMatch(/ya existe/i)
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Bugfix #651: `_` no es comodín — `a_b@…` no es un duplicado de `a.b@…`.
  it('un email con `_` no se toma por duplicado del que coincidiría con el patrón', async () => {
    const sufijo = randomUUID()
    limpieza.usuario(await crearPerfilDePrueba(`comodin.deportista.${sufijo}@test.local`, { rol: 'deportista' }))

    const email = `comodin_deportista_${sufijo}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: `Deportista de prueba ${sufijo}`, primerApellido: 'Prueba', email },
    })

    const { data: perfil } = await admin.from('usuarios').select('id').eq('email', email).maybeSingle()
    if (perfil?.id) limpieza.usuario(perfil.id)
    expect(response.status).toBe(200)
    expect(perfil).not.toBeNull()
  })

  it('un entrenador (no admin) no puede invitar', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: 'Deportista de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(403)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('sin sesión no se puede invitar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: 'Deportista de prueba', primerApellido: 'Prueba', email: `otro-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(401)
  })

  it('da de alta sin cuenta, con fecha de solo año, sin enviar ningún email (feature #579)', async () => {
    const personaId = await altaSinCuenta('2015')

    const { data: persona } = await admin
      .from('personas')
      .select('fecha_nacimiento, fecha_nacimiento_solo_anio, persona_roles(rol), usuarios(id)')
      .eq('id', personaId)
      .single()
    expect(persona?.fecha_nacimiento).toBe('2015-12-31')
    expect(persona?.fecha_nacimiento_solo_anio).toBe(true)
    expect(persona?.persona_roles?.map((r) => r.rol)).toEqual(['deportista'])
    expect(persona?.usuarios).toEqual([])
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('da de alta sin fecha de nacimiento (feature #622)', async () => {
    const personaId = await altaSinCuenta('')

    const { data: persona } = await admin
      .from('personas')
      .select('fecha_nacimiento, mayor_de_14_sin_fecha')
      .eq('id', personaId)
      .single()
    expect(persona).toEqual({ fecha_nacimiento: null, mayor_de_14_sin_fecha: false })
  })

  it('sin fecha y sin "ha cumplido 14 años" no crea cuenta (feature #622)', async () => {
    const nombre = `Deportista sin fecha ${randomUUID()}`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre, primerApellido: 'Prueba', crearCuenta: true, email: `sin-fecha-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/menor de 14/i)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombre)
    expect(data).toEqual([])
  })

  it('sin fecha y con "ha cumplido 14 años" crea la cuenta (feature #622)', async () => {
    const email = `mayor-sin-fecha-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre: `Deportista mayor sin fecha ${randomUUID()}`, primerApellido: 'Prueba', mayorDe14SinFecha: true, crearCuenta: true, email },
    })

    expect(response.status).toBe(200)
    const { personaId } = await response.json()
    limpieza.persona(personaId)
    const { data: usuario } = await admin.from('usuarios').select('id').eq('persona_id', personaId).single()
    if (usuario?.id) limpieza.usuario(usuario.id)
    const { data: persona } = await admin
      .from('personas')
      .select('fecha_nacimiento, mayor_de_14_sin_fecha')
      .eq('id', personaId)
      .single()
    expect(persona).toEqual({ fecha_nacimiento: null, mayor_de_14_sin_fecha: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
  })

  it('con fecha, "ha cumplido 14 años" no cuenta: manda la fecha (feature #622)', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: {
        nombre: `Deportista menor declarado ${randomUUID()}`, primerApellido: 'Prueba',
        fechaNacimiento: '2015',
        mayorDe14SinFecha: true,
        crearCuenta: true,
        email: `menor-declarado-${randomUUID()}@test.local`,
      },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/menor de 14/i)
  })

  it('no crea cuenta a un menor de 14 (ni la persona)', async () => {
    const nombre = `Deportista menor ${randomUUID()}`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { nombre, primerApellido: 'Prueba', fechaNacimiento: '2015', crearCuenta: true, email: `menor-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/menor de 14/i)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombre)
    expect(data).toEqual([])
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('crea la cuenta de un deportista existente que ya tiene 14 años (feature #579)', async () => {
    const personaId = await altaSinCuenta('2010')
    const email = `cumple-14-${randomUUID()}@test.local`

    const response = await peticionComo('admin', POST, { method: 'POST', body: { personaId, email } })

    expect(response.status).toBe(200)
    const { data: usuario } = await admin.from('usuarios').select('id, persona_id').eq('email', email).single()
    if (usuario?.id) limpieza.usuario(usuario.id)
    expect(usuario?.persona_id).toBe(personaId)
    expect(sendMail).toHaveBeenCalledTimes(1)
  })

  it('no crea la cuenta de un deportista existente menor de 14', async () => {
    const personaId = await altaSinCuenta('2015')

    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId, email: `menor-existente-${randomUUID()}@test.local` },
    })

    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/menor de 14/i)
    const { data } = await admin.from('usuarios').select('id').eq('persona_id', personaId)
    expect(data).toEqual([])
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD". Feature
  // #144: sin email, solo el usuario nominal, que devuelve la respuesta.
  it('alta sin email: crea la cuenta con usuario nominal y una contraseña temporal aleatoria, y las devuelve una vez', async () => {
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: `Deportista de prueba ${randomUUID()}`, primerApellido: 'Peña', segundoApellido: 'de la Fuente' },
    })
    const { username } = await response.clone().json()
    expect(username).toMatch(/^deportistadeprueba[a-z]*\.penfue\d*$/)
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

  it('crear la cuenta de un deportista existente sin email también devuelve su usuario y su contraseña temporal', async () => {
    const personaId = await altaSinCuenta('2000')
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId },
    })
    const { data: cuenta } = await admin
      .from('usuarios')
      .select('id, username')
      .eq('persona_id', personaId)
      .maybeSingle()
    if (cuenta?.id) limpieza.usuario(cuenta.id)

    expect(response.status).toBe(200)
    const { contrasenaTemporal, username } = await response.json()
    expect(username).toBe(cuenta!.username)
    expect(await verificarContrasena(contrasenaTemporal, (await hashDeContrasenaDe(cuenta!.id))!)).toBe(true)
  })

  it('no crea una segunda cuenta a un deportista que ya la tiene', async () => {
    const personaId = await altaSinCuenta('2010')
    const primera = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId },
    })
    expect(primera.status).toBe(200)
    const { data: cuenta } = await admin.from('usuarios').select('id').eq('persona_id', personaId).single()
    limpieza.usuario(cuenta!.id)

    const segunda = await peticionComo('admin', POST, {
      method: 'POST',
      body: { personaId },
    })

    expect(segunda.status).toBe(400)
    expect((await segunda.json()).error).toMatch(/ya tiene cuenta/i)
  })

  it('invitar → fijar contraseña → la identidad resuelve solo el rol deportista (no admin ni entrenador)', async () => {
    const email = `flujo-deportista-${randomUUID()}@test.local`
    const response = await peticionComo('admin', POST, {
      method: 'POST',
      body: { ...CON_CUENTA, nombre: `Deportista de prueba ${randomUUID()}`, primerApellido: 'Prueba', email },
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

  // Bugfix #668: una entrenadora que también juega se creaba dos veces.
  describe('persona que ya existe con el mismo nombre y apellidos', () => {
    async function crearEntrenadora(): Promise<{ id: string; nombrePila: string }> {
      const nombrePila = `Paula ${randomUUID()}`
      const { data, error } = await admin
        .from('personas')
        .insert({ nombre_pila: nombrePila, primer_apellido: 'Carrillo', segundo_apellido: 'Bernal' })
        .select('id')
        .single()
      if (error || !data) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
      limpieza.persona(data.id)
      const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: data.id, rol: 'entrenador' })
      if (errorRol) throw new Error(`No se pudo asignar el rol de prueba: ${errorRol.message}`)
      return { id: data.id, nombrePila }
    }

    async function personasLlamadas(nombrePila: string) {
      const { data } = await admin.from('personas').select('id, persona_roles(rol)').ilike('nombre_pila', nombrePila)
      for (const p of data ?? []) limpieza.persona(p.id)
      return data ?? []
    }

    it('no crea otra: responde 409 con la persona existente y sus roles (sin distinguir tildes ni mayúsculas)', async () => {
      const entrenadora = await crearEntrenadora()
      const response = await peticionComo('admin', POST, {
        method: 'POST',
        body: { nombre: entrenadora.nombrePila.toUpperCase(), primerApellido: 'Carrillo', segundoApellido: 'Bérnal' },
      })

      expect(response.status).toBe(409)
      expect((await response.json()).posiblesDuplicados).toEqual([
        { id: entrenadora.id, nombre: `${entrenadora.nombrePila} Carrillo Bernal`, roles: ['entrenador'] },
      ])
      expect(await personasLlamadas(entrenadora.nombrePila)).toHaveLength(1)
    })

    it('también con un nombre casi igual (una errata)', async () => {
      const entrenadora = await crearEntrenadora()
      const response = await peticionComo('admin', POST, {
        method: 'POST',
        body: { nombre: entrenadora.nombrePila, primerApellido: 'Carrilllo', segundoApellido: 'Bernal' },
      })

      expect(response.status).toBe(409)
      expect((await response.json()).posiblesDuplicados).toEqual([
        { id: entrenadora.id, nombre: `${entrenadora.nombrePila} Carrillo Bernal`, roles: ['entrenador'] },
      ])
      expect(await personasLlamadas(entrenadora.nombrePila)).toHaveLength(1)
    })

    it('con confirmarHomonimo crea otra persona (homónimo real)', async () => {
      const entrenadora = await crearEntrenadora()
      const response = await peticionComo('admin', POST, {
        method: 'POST',
        body: { nombre: entrenadora.nombrePila, primerApellido: 'Carrillo', segundoApellido: 'Bernal', confirmarHomonimo: true },
      })

      expect(response.status).toBe(200)
      const personas = await personasLlamadas(entrenadora.nombrePila)
      expect(personas).toHaveLength(2)
      expect(personas.find((p) => p.id !== entrenadora.id)?.persona_roles).toEqual([{ rol: 'deportista' }])
    })

    it('con personaExistenteId le añade el rol de deportista sin crear otra persona; una segunda vez da error', async () => {
      const entrenadora = await crearEntrenadora()
      const response = await peticionComo('admin', POST, { method: 'POST', body: { personaExistenteId: entrenadora.id } })

      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ ok: true, personaId: entrenadora.id })
      const personas = await personasLlamadas(entrenadora.nombrePila)
      expect(personas).toHaveLength(1)
      expect(personas[0].persona_roles.map((r: { rol: string }) => r.rol).sort()).toEqual(['deportista', 'entrenador'])

      const segunda = await peticionComo('admin', POST, { method: 'POST', body: { personaExistenteId: entrenadora.id } })
      expect(segunda.status).toBe(400)
      expect((await segunda.json()).error).toMatch(/ya es deportista/i)
    })

    it('un entrenador (sin gestionarPersonas) no puede añadir el rol', async () => {
      const entrenadora = await crearEntrenadora()
      const response = await peticionComo('entrenadorPrincipal', POST, { method: 'POST', body: { personaExistenteId: entrenadora.id } })

      expect(response.status).toBe(403)
      const personas = await personasLlamadas(entrenadora.nombrePila)
      expect(personas[0].persona_roles).toEqual([{ rol: 'entrenador' }])
    })
  })
})
