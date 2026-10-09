import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPersonaDeportistaDePrueba(fechaNacimiento: string | null = null): Promise<string> {
  const nombre = `Deportista de prueba ${randomUUID()}`
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ nombre_pila: nombre, primer_apellido: '', fecha_nacimiento: fechaNacimiento })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(persona.id as string)

  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'deportista' })
  if (errorRol) throw new Error(`No se pudo asignar el rol deportista: ${errorRol.message}`)

  return persona.id as string
}

async function crearEquipoDePrueba(nombre: string): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

describe('obtenerFichaDeportista', () => {
  it('devuelve la persona y solo los equipos con alta activa', async () => {
    const personaId = await crearPersonaDeportistaDePrueba('2010-05-20')
    const equipoActivo = await crearEquipoDePrueba(`Equipo activo ${randomUUID()}`)
    const equipoBaja = await crearEquipoDePrueba(`Equipo de baja ${randomUUID()}`)

    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipoActivo })
    await admin
      .from('equipo_deportistas')
      .insert({ persona_id: personaId, equipo_id: equipoBaja, fecha_baja: '2020-01-01' })

    const ficha = await obtenerFichaDeportista(personaId, usuarioPruebaId)

    expect(ficha).not.toBeNull()
    expect(ficha?.fechaNacimiento).toBe('2010-05-20')
    expect(ficha?.equipos.map((e) => e.id)).toEqual([equipoActivo])
  })

  it('un deportista puede tener alta activa en más de un equipo a la vez', async () => {
    const personaId = await crearPersonaDeportistaDePrueba()
    const equipoA = await crearEquipoDePrueba(`Equipo A ${randomUUID()}`)
    const equipoB = await crearEquipoDePrueba(`Equipo B ${randomUUID()}`)

    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipoA })
    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipoB })

    const ficha = await obtenerFichaDeportista(personaId, usuarioPruebaId)

    expect(ficha?.equipos.map((e) => e.id).sort()).toEqual([equipoA, equipoB].sort())
  })

  it('sin ningún equipo, devuelve la lista vacía', async () => {
    const personaId = await crearPersonaDeportistaDePrueba()

    const ficha = await obtenerFichaDeportista(personaId, usuarioPruebaId)

    expect(ficha?.equipos).toEqual([])
  })

  it('persona inexistente: devuelve null', async () => {
    const ficha = await obtenerFichaDeportista(randomUUID(), usuarioPruebaId)
    expect(ficha).toBeNull()
  })
})
