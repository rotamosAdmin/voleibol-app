import { randomInt } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #144: nombre y apellidos por separado (`personas.nombre` pasa a
// ser la columna generada) y nombre de usuario nominal calculado por la
// base de datos: nombre.AAABBB, con el primer número libre si ya existe.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Nombre de pila inventado, para que su usuario no choque con el de otras pruebas. */
function nombreAleatorio(): string {
  const letras = Array.from({ length: 10 }, () => String.fromCharCode(97 + randomInt(26))).join('')
  return `Zz${letras}`
}

async function crearPersona(nombrePila: string, primerApellido: string, segundoApellido: string | null): Promise<string> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      'insert into personas (nombre_pila, primer_apellido, segundo_apellido) values ($1, $2, $3) returning id',
      [nombrePila, primerApellido, segundoApellido]
    )
  )
  return limpieza.persona(rows[0].id)
}

async function crearCuenta(personaId: string, email: string | null = null): Promise<{ id: string; username: string }> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string; username: string }>(
      'insert into usuarios (persona_id, email) values ($1, $2) returning id, username',
      [personaId, email]
    )
  )
  limpieza.usuario(rows[0].id)
  return rows[0]
}

describe('partir_nombre_completo (migración de los nombres existentes)', () => {
  it.each([
    ['María Pérez Gómez', 'María', 'Pérez', 'Gómez'],
    ['José Luis García Rodríguez', 'José Luis', 'García', 'Rodríguez'],
    ['Ana de la Fuente García', 'Ana', 'de la Fuente', 'García'],
    ['Ana García de la Fuente', 'Ana', 'García', 'de la Fuente'],
    ['Pedro del Río de Castro', 'Pedro', 'del Río', 'de Castro'],
    ['Juan de las Heras De Los Santos', 'Juan', 'de las Heras', 'De Los Santos'],
    ['  María   Pérez  Gómez ', 'María', 'Pérez', 'Gómez'],
    ['Ana García', 'Ana', 'García', null],
    ['Persona suprimida · 1234abcd', 'Persona suprimida', '·', '1234abcd'],
  ])('"%s" → %s / %s / %s', async (completo, nombrePila, primerApellido, segundoApellido) => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query('select * from partir_nombre_completo($1)', [completo])
    )
    expect(rows[0]).toEqual({ nombre_pila: nombrePila, primer_apellido: primerApellido, segundo_apellido: segundoApellido })
  })
})

describe('username_nominal_base', () => {
  it.each([
    ['María', 'Pérez', 'Gómez', 'maria.pergom'],
    ['José Luis', 'García', 'Rodríguez', 'joseluis.garrod'],
    ['Íñigo', 'Núñez', 'Ibáñez', 'inigo.nuniba'],
    ['Ana', 'de la Fuente', 'del Río', 'ana.fuerio'],
    ['Ana', 'Gil', 'Oz', 'ana.giloz'],
    ['Ana', 'Pérez-Gómez', null, 'ana.per'],
    ['MARÍA JOSÉ', 'PÉREZ', 'GÓMEZ', 'mariajose.pergom'],
  ])('%s %s %s → %s', async (nombrePila, primerApellido, segundoApellido, esperado) => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ base: string }>('select username_nominal_base($1, $2, $3) as base', [nombrePila, primerApellido, segundoApellido])
    )
    expect(rows[0].base).toBe(esperado)
  })
})

describe('nombre completo generado', () => {
  it('personas.nombre se genera con nombre y apellidos, y ya puede repetirse', async () => {
    const nombrePila = nombreAleatorio()
    const ids = [await crearPersona(nombrePila, 'Pérez', 'Gómez'), await crearPersona(nombrePila, 'Pérez', 'Gómez')]
    const sinSegundo = await crearPersona(nombrePila, 'Pérez', null)

    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ id: string; nombre: string }>('select id, nombre from personas where id = any($1::uuid[])', [[...ids, sinSegundo]])
    )
    const nombrePorId = new Map(rows.map((r) => [r.id, r.nombre]))
    expect(nombrePorId.get(ids[0])).toBe(`${nombrePila} Pérez Gómez`)
    expect(nombrePorId.get(ids[1])).toBe(`${nombrePila} Pérez Gómez`)
    expect(nombrePorId.get(sinSegundo)).toBe(`${nombrePila} Pérez`)
  })
})

describe('usuario nominal de una cuenta', () => {
  it('toda cuenta nueva recibe el usuario nominal, con número si la base ya existe (con o sin email)', async () => {
    const nombrePila = nombreAleatorio()
    const base = `${nombrePila.toLowerCase()}.pergom`

    const primera = await crearCuenta(await crearPersona(nombrePila, 'Pérez', 'Gómez'))
    const segunda = await crearCuenta(await crearPersona(nombrePila, 'Perodro', 'Gomis'), `nominal-${randomInt(1e9)}@test.local`)
    const tercera = await crearCuenta(await crearPersona(nombrePila, 'Peris', 'Gomera'))

    expect([primera.username, segunda.username, tercera.username]).toEqual([base, `${base}1`, `${base}2`])
  })

  it('un hueco en la numeración se reutiliza (primer número libre)', async () => {
    const nombrePila = nombreAleatorio()
    const base = `${nombrePila.toLowerCase()}.rui`

    await crearCuenta(await crearPersona(nombrePila, 'Ruiz', null))
    const segunda = await crearCuenta(await crearPersona(nombrePila, 'Ruiz', null))
    await crearCuenta(await crearPersona(nombrePila, 'Ruiz', null))
    await conTransaccionPropietario((client) => client.query('delete from usuarios where id = $1', [segunda.id]))

    const cuarta = await crearCuenta(await crearPersona(nombrePila, 'Ruiz', null))
    expect(cuarta.username).toBe(`${base}1`)
  })

  it('al cambiar el nombre o los apellidos se recalcula; si la base no cambia, se conserva (con su número)', async () => {
    const nombrePila = nombreAleatorio()
    await crearCuenta(await crearPersona(nombrePila, 'Pérez', 'Gómez'))
    const personaId = await crearPersona(nombrePila, 'Pérez', 'Gómez')
    const cuenta = await crearCuenta(personaId)
    expect(cuenta.username).toBe(`${nombrePila.toLowerCase()}.pergom1`)

    const usuarioActual = async () =>
      (
        await conTransaccionPropietario((client) =>
          client.query<{ username: string }>('select username from usuarios where id = $1', [cuenta.id])
        )
      ).rows[0].username

    // Mismo resultado de base (Pérez → "per"): se conserva, número incluido.
    await conTransaccionPropietario((client) =>
      client.query("update personas set primer_apellido = 'Peral' where id = $1", [personaId])
    )
    expect(await usuarioActual()).toBe(`${nombrePila.toLowerCase()}.pergom1`)

    await conTransaccionPropietario((client) =>
      client.query("update personas set segundo_apellido = 'Ruiz' where id = $1", [personaId])
    )
    expect(await usuarioActual()).toBe(`${nombrePila.toLowerCase()}.perrui`)
  })

  it('el usuario se guarda siempre en minúsculas y no puede faltar', async () => {
    const personaId = await crearPersona(nombreAleatorio(), 'Pérez', 'Gómez')
    const cuenta = await crearCuenta(personaId)

    await expect(
      conTransaccionPropietario((client) => client.query("update usuarios set username = 'Mayusculas.X' where id = $1", [cuenta.id]))
    ).rejects.toThrow(/usuarios_username_minusculas_chk/)
    await expect(
      conTransaccionPropietario((client) => client.query('update usuarios set username = null where id = $1', [cuenta.id]))
    ).rejects.toThrow(/null value/)
  })
})
