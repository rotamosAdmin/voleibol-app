import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { POST } from '@/app/api/importar-deportistas/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { hashDeContrasenaDe } from '../setup/credencialesDePrueba'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { COLUMNAS_IMPORTAR_DEPORTISTAS } from '@/lib/deportista/importarDeportistas'
import { EMAILS_HOSTILES } from '../setup/emailsHostiles'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Mismo mecanismo que tests/api/deportistas.test.ts: la invitación por
// email de una fila con `email` reutiliza enviarInvitacion().
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

// Fallo forzado del alta en equipo, después de insertar la persona en la
// misma transacción — para comprobar que la fila no queda a medias.
let fallarAltaEnEquipo = false
vi.mock('@/lib/db/equipoDeportistas', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/db/equipoDeportistas')>()
  return {
    ...original,
    darDeAltaEnEquipo: async (...args: Parameters<typeof original.darDeAltaEnEquipo>) => {
      if (fallarAltaEnEquipo) throw new Error('fallo forzado')
      return original.darDeAltaEnEquipo(...args)
    },
  }
})

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

beforeEach(() => {
  sendMail.mockClear()
})

const CABECERA = COLUMNAS_IMPORTAR_DEPORTISTAS.join(';')

type Fila = Partial<Record<(typeof COLUMNAS_IMPORTAR_DEPORTISTAS)[number], string>>

// Feature #144: con nombre y sin apellido1 explícito, uno fijo — el nombre
// único de cada prueba va en `nombre` (nombre de pila).
function csv(...filas: Fila[]): string {
  return [
    CABECERA,
    ...filas.map((f) => {
      const fila: Fila = f.nombre && f.apellido1 === undefined ? { ...f, apellido1: 'Prueba' } : f
      return COLUMNAS_IMPORTAR_DEPORTISTAS.map((c) => fila[c] ?? '').join(';')
    }),
  ].join('\n')
}

function nombreUnico(prefijo = 'Deportista CSV') {
  return `${prefijo} ${randomUUID()}`
}

async function importarComo(usuario: Parameters<typeof peticionComo>[0], contenidoCSV: string) {
  const response = await peticionComo(usuario, POST, { method: 'POST', body: { contenidoCSV } })
  return { status: response.status, datos: await response.json() }
}

/** Persona (y su cuenta, si la tiene) creada por la importación, registrada para limpiarla. */
async function personaCreada(nombre: string) {
  const { data } = await admin
    .from('personas')
    .select(
      'id, nombre, primer_apellido, segundo_apellido, fecha_nacimiento, fecha_nacimiento_solo_anio, mayor_de_14_sin_fecha, persona_roles(rol), usuarios(id, email, username)'
    )
    .eq('nombre_pila', nombre)
    .maybeSingle()
  if (!data) return null
  for (const u of data.usuarios ?? []) limpieza.usuario(u.id)
  limpieza.persona(data.id)
  return data
}

async function crearEquipo(opciones: { temporadaCerrada?: boolean } = {}) {
  const nombre = `Equipo CSV deportistas ${randomUUID()}`
  let temporadaId: string | undefined
  if (opciones.temporadaCerrada) {
    temporadaId = randomUUID()
    const { error } = await admin.from('temporadas').insert({
      id: temporadaId,
      nombre: `Temporada cerrada ${temporadaId}`,
      fecha_inicio: '2020-09-01',
      fecha_fin: '2021-06-30',
      activa: false,
    })
    if (error) throw new Error(`No se pudo crear la temporada de prueba: ${error.message}`)
    limpieza.temporada(temporadaId)
  }
  const { data, error } = await admin
    .from('equipos')
    .insert({ nombre, ...(temporadaId ? { temporada_id: temporadaId } : {}) })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  limpieza.equipo(data.id)
  if (temporadaId) {
    const { error: errorCierre } = await admin
      .from('temporadas')
      .update({ cerrada: true, cerrada_en: new Date().toISOString() })
      .eq('id', temporadaId)
    if (errorCierre) throw new Error(`No se pudo cerrar la temporada de prueba: ${errorCierre.message}`)
  }
  return { id: data.id as string, nombre }
}

describe('POST /api/importar-deportistas', () => {
  it('rechaza sin sesión', async () => {
    const response = await peticionSinSesion(POST, { method: 'POST', body: { contenidoCSV: csv({ nombre: 'X' }) } })
    expect(response.status).toBe(401)
  })

  it('rechaza a la secretaria (sin gestionarDeportivo) y al director técnico (sin gestionarPersonas)', async () => {
    const nombre = nombreUnico()
    for (const usuario of ['secretaria', 'directorTecnico'] as const) {
      const { status } = await importarComo(usuario, csv({ nombre }))
      expect(status).toBe(403)
    }
    expect(await personaCreada(nombre)).toBeNull()
  })

  it('rechaza un CSV sin las columnas esperadas', async () => {
    const { status, datos } = await importarComo('admin', 'nombre;equipo\nAna;Infantil')
    expect(status).toBe(400)
    expect(datos.error).toMatch(/cabecera/)
  })

  it('una fila con solo el nombre crea un deportista sin cuenta ni equipo', async () => {
    const nombre = nombreUnico()
    const { status, datos } = await importarComo('admin', csv({ nombre }))

    expect(status).toBe(200)
    expect(datos).toMatchObject({ total: 1, ok: 1, errores: 0 })
    const persona = await personaCreada(nombre)
    expect(persona!.persona_roles.map((r) => r.rol)).toEqual(['deportista'])
    expect(persona!.usuarios).toEqual([])
    const { data: altas } = await admin.from('equipo_deportistas').select('id').eq('persona_id', persona!.id)
    expect(altas).toEqual([])
  })

  it('guarda la fecha de nacimiento (año) y "mayor de 14" sin fecha', async () => {
    const conAnio = nombreUnico()
    const sinFecha = nombreUnico()
    const { datos } = await importarComo('admin', csv({ nombre: conAnio, fecha_nacimiento: '2012' }, { nombre: sinFecha, mayor_de_14: 'Sí' }))

    expect(datos).toMatchObject({ total: 2, ok: 2 })
    expect(await personaCreada(conAnio)).toMatchObject({ fecha_nacimiento: '2012-12-31', fecha_nacimiento_solo_anio: true, mayor_de_14_sin_fecha: false })
    expect(await personaCreada(sinFecha)).toMatchObject({ fecha_nacimiento: null, mayor_de_14_sin_fecha: true })
  })

  it('guarda nombre y apellidos por separado (apellido2 opcional)', async () => {
    const conDos = nombreUnico()
    const conUno = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv({ nombre: conDos, apellido1: 'de la Fuente', apellido2: 'García' }, { nombre: conUno, apellido1: 'Ruiz' })
    )

    expect(datos).toMatchObject({ total: 2, ok: 2 })
    expect(await personaCreada(conDos)).toMatchObject({
      nombre: `${conDos} de la Fuente García`,
      primer_apellido: 'de la Fuente',
      segundo_apellido: 'García',
    })
    expect(await personaCreada(conUno)).toMatchObject({ nombre: `${conUno} Ruiz`, segundo_apellido: null })
  })

  it('con email crea la cuenta y envía la invitación; con crear_cuenta, la cuenta sin invitación — las dos con usuario nominal', async () => {
    const conEmail = nombreUnico()
    const conUsuario = nombreUnico()
    const email = `csv-${randomUUID()}@test.local`

    const { datos } = await importarComo(
      'admin',
      csv(
        { nombre: conEmail, apellido1: 'Pérez', apellido2: 'Gómez', fecha_nacimiento: '2000', email },
        { nombre: conUsuario, apellido1: 'Pérez', apellido2: 'Gómez', mayor_de_14: 'x', crear_cuenta: 'sí' }
      )
    )

    expect(datos).toMatchObject({ total: 2, ok: 2, errores: 0 })
    const cuentaEmail = (await personaCreada(conEmail))!.usuarios
    const cuentaUsuario = (await personaCreada(conUsuario))!.usuarios
    expect(cuentaEmail).toEqual([expect.objectContaining({ email, username: expect.stringMatching(/\.pergom\d*$/) })])
    expect(cuentaUsuario).toEqual([expect.objectContaining({ email: null, username: expect.stringMatching(/\.pergom\d*$/) })])
    const username = cuentaUsuario[0].username
    // El usuario asignado aparece en el resultado de su fila.
    expect(datos.resultados[1].mensaje).toContain(`usuario ${username}`)
    // Feature #647: la cuenta sin email lleva su contraseña temporal en el
    // resultado de su fila (y la que tiene email, no).
    const [filaEmail, filaUsuario] = datos.resultados
    expect(filaEmail.contrasena).toBeUndefined()
    expect(filaUsuario.contrasena).toMatch(/^[A-Za-z0-9]{12}$/)
    const { data: cuenta } = await admin.from('usuarios').select('id').eq('username', username).single()
    expect(await verificarContrasena(filaUsuario.contrasena, (await hashDeContrasenaDe(cuenta!.id))!)).toBe(true)
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
  })

  it('un menor de 14 (o sin constancia de que los tenga) con cuenta da error y no crea nada', async () => {
    const menor = nombreUnico()
    const sinConstancia = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv(
        { nombre: menor, fecha_nacimiento: String(new Date().getFullYear() - 5), email: `menor-${randomUUID()}@test.local` },
        { nombre: sinConstancia, crear_cuenta: 'sí' }
      )
    )

    expect(datos).toMatchObject({ total: 2, ok: 0, errores: 2 })
    expect(datos.resultados[0].mensaje).toMatch(/menor de 14/)
    expect(await personaCreada(menor)).toBeNull()
    expect(await personaCreada(sinConstancia)).toBeNull()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('con equipo, da de alta en él con dorsal y posiciones (principal + otras, en femenino o con tildes)', async () => {
    const equipo = await crearEquipo()
    const nombre = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv({ nombre, equipo: equipo.nombre.toUpperCase(), dorsal: '7', posicion_principal: 'Colocadora', otras_posiciones: 'Líbero, receptora-atacante' })
    )

    expect(datos).toMatchObject({ total: 1, ok: 1 })
    const persona = await personaCreada(nombre)
    const { data: altas } = await admin
      .from('equipo_deportistas')
      .select('equipo_id, dorsal_camiseta, fecha_baja, equipo_deportista_posiciones(posicion, es_principal)')
      .eq('persona_id', persona!.id)
    expect(altas).toHaveLength(1)
    expect(altas![0]).toMatchObject({ equipo_id: equipo.id, dorsal_camiseta: 7, fecha_baja: null })
    expect(altas![0].equipo_deportista_posiciones).toEqual(
      expect.arrayContaining([
        { posicion: 'colocador', es_principal: true },
        { posicion: 'libero', es_principal: false },
        { posicion: 'receptor_atacante', es_principal: false },
      ])
    )
  })

  it('cada tipo de error explica qué corregir y no deja datos', async () => {
    const equipo = await crearEquipo()
    const equipoCerrado = await crearEquipo({ temporadaCerrada: true })
    const nombres = Array.from({ length: 9 }, () => nombreUnico())

    const { datos } = await importarComo(
      'admin',
      csv(
        { nombre: nombres[0], equipo: 'Equipo que no existe' },
        { nombre: nombres[1], equipo: equipo.nombre, posicion_principal: 'Portera' },
        { nombre: nombres[2], dorsal: '4' },
        { nombre: nombres[3], equipo: equipo.nombre, dorsal: 'siete' },
        { nombre: nombres[4], equipo: equipo.nombre, otras_posiciones: 'Central' },
        { nombre: nombres[5], equipo: equipoCerrado.nombre },
        { nombre: nombres[6], fecha_nacimiento: '31/02/2010' },
        { nombre: nombres[7], mayor_de_14: 'quizá' },
        { fecha_nacimiento: '2010' },
        { nombre: nombres[8], apellido1: '' }
      )
    )

    expect(datos).toMatchObject({ total: 10, ok: 0, errores: 10 })
    const mensajes = datos.resultados.map((r: { mensaje: string }) => r.mensaje)
    expect(mensajes[0]).toMatch(/No existe ningún equipo/)
    expect(mensajes[1]).toMatch(/no es una posición válida/)
    expect(mensajes[2]).toMatch(/solo se pueden indicar junto con un equipo/)
    expect(mensajes[3]).toMatch(/no es un dorsal válido/)
    expect(mensajes[4]).toMatch(/posición principal/)
    expect(mensajes[5]).toMatch(/está cerrada/)
    expect(mensajes[6]).toMatch(/no existe/)
    expect(mensajes[7]).toMatch(/mayor_de_14/)
    expect(mensajes[8]).toMatch(/nombre es obligatorio/)
    expect(mensajes[9]).toMatch(/primer apellido es obligatorio/)
    for (const nombre of nombres) expect(await personaCreada(nombre)).toBeNull()
  })

  // Techdebt #1037: una dirección «doble» en el CSV da error en su fila, sin
  // cuenta ni invitación, y no bloquea el resto.
  it('un email con forma de dirección doble da error en su fila, sin crear nada ni enviar la invitación', async () => {
    const buenos = nombreUnico()
    const hostiles = EMAILS_HOSTILES.filter((email) => !/[;"\n\r]/.test(email)).map((email) => ({ nombre: nombreUnico('Hostil CSV'), email, mayor_de_14: 'sí' }))
    const { datos } = await importarComo('admin', csv({ nombre: buenos }, ...hostiles))

    expect(datos).toMatchObject({ total: hostiles.length + 1, ok: 1, errores: hostiles.length })
    for (const resultado of datos.resultados.slice(1)) {
      expect(resultado).toMatchObject({ estado: 'error', mensaje: expect.stringMatching(/correo electrónico válido/i) })
    }
    expect(await personaCreada(buenos)).not.toBeNull()
    for (const { nombre } of hostiles) expect(await personaCreada(nombre)).toBeNull()
    expect(sendMail).not.toHaveBeenCalled()
  })

  // Feature #144: el nombre ya puede repetirse; el email de login, no.
  it('un email ya existente da error, también si se repite dentro del mismo archivo, sin bloquear el resto', async () => {
    const primero = nombreUnico()
    const repetido = nombreUnico()
    const otro = nombreUnico()
    const email = `csv-repetido-${randomUUID()}@test.local`
    const { datos } = await importarComo(
      'admin',
      csv({ nombre: primero, email, mayor_de_14: 'sí' }, { nombre: repetido, email, mayor_de_14: 'sí' }, { nombre: otro })
    )

    expect(datos).toMatchObject({ total: 3, ok: 2, errores: 1 })
    expect(datos.resultados[1]).toMatchObject({ fila: 3, estado: 'error', mensaje: expect.stringMatching(/Ya existe una cuenta con ese email/) })
    expect(await personaCreada(primero)).not.toBeNull()
    expect(await personaCreada(repetido)).toBeNull()
    expect(await personaCreada(otro)).not.toBeNull()
  })

  // Bugfix #668: una entrenadora que también juega venía en el CSV y se
  // creó una segunda persona. El CSV no puede preguntar si es la misma: la
  // fila da error y se da de alta a mano desde "Nuevo deportista".
  it('una persona que ya existe con el mismo nombre y apellidos (aunque cambien tildes o mayúsculas) da error y no crea otra', async () => {
    const nombrePila = nombreUnico('Paula')
    const { data: existente, error: errorPersona } = await admin
      .from('personas')
      .insert({ nombre_pila: nombrePila, primer_apellido: 'Carrillo', segundo_apellido: 'Bernal' })
      .select('id')
      .single()
    if (errorPersona || !existente) throw new Error(`No se pudo crear la persona de prueba: ${errorPersona?.message}`)
    limpieza.persona(existente.id)
    await admin.from('persona_roles').insert({ persona_id: existente.id, rol: 'entrenador' })

    const otro = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv({ nombre: nombrePila.toUpperCase(), apellido1: 'Carrillo', apellido2: 'Bérnal' }, { nombre: otro })
    )

    expect(datos).toMatchObject({ total: 2, ok: 1, errores: 1 })
    expect(datos.resultados[0]).toMatchObject({
      fila: 2,
      estado: 'error',
      mensaje: `Ya existe ${nombrePila} Carrillo Bernal (entrenador), con un nombre igual o casi igual. Si es la misma persona, añádele el rol de deportista desde "Nuevo deportista"; si es otra, dala de alta allí.`,
    })
    const { data: mismoNombre } = await admin.from('personas').select('id, persona_roles(rol)').ilike('nombre_pila', nombrePila)
    expect(mismoNombre).toEqual([{ id: existente.id, persona_roles: [{ rol: 'entrenador' }] }])
    expect(await personaCreada(otro)).not.toBeNull()
  })

  // El caso real de Producción: una de las dos fichas tenía una errata.
  it('un nombre casi igual (una errata) también da error', async () => {
    const nombrePila = nombreUnico('Paula')
    const { data: existente, error: errorPersona } = await admin
      .from('personas')
      .insert({ nombre_pila: nombrePila, primer_apellido: 'Carrilllo', segundo_apellido: 'Bernal' })
      .select('id')
      .single()
    if (errorPersona || !existente) throw new Error(`No se pudo crear la persona de prueba: ${errorPersona?.message}`)
    limpieza.persona(existente.id)

    const { datos } = await importarComo('admin', csv({ nombre: nombrePila, apellido1: 'Carrillo', apellido2: 'Bernal' }))

    expect(datos).toMatchObject({ total: 1, ok: 0, errores: 1 })
    expect(datos.resultados[0].mensaje).toMatch(`Ya existe ${nombrePila} Carrilllo Bernal, con un nombre igual o casi igual`)
    const { data } = await admin.from('personas').select('id').eq('nombre_pila', nombrePila)
    expect(data).toEqual([{ id: existente.id }])
  })

  it('el mismo nombre (o casi) repetido dentro del archivo da error en las filas siguientes', async () => {
    const homonimo = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv(
        { nombre: homonimo, apellido1: 'Pérez', apellido2: 'Gómez' },
        { nombre: homonimo, apellido1: 'Perez', apellido2: 'Gomez' },
        { nombre: homonimo, apellido1: 'Peres', apellido2: 'Gomes' }
      )
    )

    const { data } = await admin.from('personas').select('id').eq('nombre_pila', homonimo)
    for (const p of data ?? []) limpieza.persona(p.id)
    expect(datos).toMatchObject({ total: 3, ok: 1, errores: 2 })
    expect(datos.resultados[1]).toMatchObject({ fila: 3, estado: 'error', mensaje: expect.stringMatching(/casi igual que la fila 2 de este archivo/) })
    expect(datos.resultados[2]).toMatchObject({ fila: 4, estado: 'error', mensaje: expect.stringMatching(/casi igual que la fila 2 de este archivo/) })
    expect(data).toHaveLength(1)
  })

  it('si falla el alta en el equipo, la fila no deja la persona creada a medias', async () => {
    const equipo = await crearEquipo()
    const nombre = nombreUnico()
    fallarAltaEnEquipo = true
    try {
      const { datos } = await importarComo('admin', csv({ nombre, equipo: equipo.nombre, dorsal: '5' }))
      expect(datos.resultados[0]).toMatchObject({ estado: 'error', mensaje: expect.stringMatching(/No se ha podido guardar/) })
    } finally {
      fallarAltaEnEquipo = false
    }
    expect(await personaCreada(nombre)).toBeNull()
  })

  it('una posición repetida (aunque se escriba distinto) da error', async () => {
    const equipo = await crearEquipo()
    const nombre = nombreUnico()
    const { datos } = await importarComo(
      'admin',
      csv({ nombre, equipo: equipo.nombre, posicion_principal: 'Colocador', otras_posiciones: 'colocadora' })
    )

    expect(datos.resultados[0]).toMatchObject({ estado: 'error', mensaje: expect.stringMatching(/repetida/) })
    expect(await personaCreada(nombre)).toBeNull()
  })

  describe('capitanía (feature #640)', () => {
    async function capitaniaDe(nombre: string) {
      const persona = await personaCreada(nombre)
      if (!persona) return undefined
      const { data } = await admin.from('equipo_deportistas').select('capitania').eq('persona_id', persona.id).single()
      return data?.capitania ?? null
    }

    it('asigna capitán y subcapitán; un segundo capitán en el mismo equipo (aunque venga en el mismo CSV) da error y no deja datos', async () => {
      const equipo = await crearEquipo()
      const [capitana, subcapitana, otraCapitana] = [nombreUnico(), nombreUnico(), nombreUnico()]

      const { datos } = await importarComo(
        'admin',
        csv(
          { nombre: capitana, equipo: equipo.nombre, capitania: 'Capitana' },
          { nombre: subcapitana, equipo: equipo.nombre, capitania: 'SC' },
          { nombre: otraCapitana, equipo: equipo.nombre, capitania: 'capitán' }
        )
      )

      expect(datos).toMatchObject({ ok: 2, errores: 1 })
      expect(datos.resultados[0].mensaje).toMatch(/capitán\/a/)
      expect(datos.resultados[2]).toMatchObject({ estado: 'error', mensaje: expect.stringContaining(capitana) })
      expect(await capitaniaDe(capitana)).toBe('capitan')
      expect(await capitaniaDe(subcapitana)).toBe('subcapitan')
      expect(await personaCreada(otraCapitana)).toBeNull()
    })

    it('un CSV sin las columnas opcionales (capitania, apellido2, crear_cuenta) sigue siendo válido', async () => {
      const equipo = await crearEquipo()
      const nombre = nombreUnico()
      const columnas = COLUMNAS_IMPORTAR_DEPORTISTAS.filter((c) => !['capitania', 'apellido2', 'crear_cuenta'].includes(c))
      const valor = (c: string) => (c === 'nombre' ? nombre : c === 'apellido1' ? 'Prueba' : c === 'equipo' ? equipo.nombre : '')
      const contenido = [columnas.join(';'), columnas.map(valor).join(';')].join('\n')

      const { status, datos } = await importarComo('admin', contenido)

      expect(status).toBe(200)
      expect(datos).toMatchObject({ ok: 1, errores: 0 })
      expect(await capitaniaDe(nombre)).toBeNull()
    })
  })
})
