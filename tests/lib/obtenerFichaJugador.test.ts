import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerFichaJugador } from '@/lib/jugador/obtenerFichaJugador'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPersonaJugadorDePrueba(fechaNacimiento: string | null = null): Promise<string> {
  const nombre = `Jugador de prueba ${randomUUID()}`
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ nombre, fecha_nacimiento: fechaNacimiento })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)

  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'jugador' })
  if (errorRol) throw new Error(`No se pudo asignar el rol jugador: ${errorRol.message}`)

  return persona.id as string
}

async function crearEquipoDePrueba(nombre: string): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

describe('obtenerFichaJugador', () => {
  it('devuelve la persona y solo los equipos con alta activa', async () => {
    const personaId = await crearPersonaJugadorDePrueba('2010-05-20')
    const equipoActivo = await crearEquipoDePrueba(`Equipo activo ${randomUUID()}`)
    const equipoBaja = await crearEquipoDePrueba(`Equipo de baja ${randomUUID()}`)

    await admin.from('equipo_jugadores').insert({ persona_id: personaId, equipo_id: equipoActivo })
    await admin
      .from('equipo_jugadores')
      .insert({ persona_id: personaId, equipo_id: equipoBaja, fecha_baja: '2020-01-01' })

    const ficha = await obtenerFichaJugador(personaId)

    expect(ficha).not.toBeNull()
    expect(ficha?.fechaNacimiento).toBe('2010-05-20')
    expect(ficha?.equipos.map((e) => e.id)).toEqual([equipoActivo])
  })

  it('un jugador puede tener alta activa en más de un equipo a la vez', async () => {
    const personaId = await crearPersonaJugadorDePrueba()
    const equipoA = await crearEquipoDePrueba(`Equipo A ${randomUUID()}`)
    const equipoB = await crearEquipoDePrueba(`Equipo B ${randomUUID()}`)

    await admin.from('equipo_jugadores').insert({ persona_id: personaId, equipo_id: equipoA })
    await admin.from('equipo_jugadores').insert({ persona_id: personaId, equipo_id: equipoB })

    const ficha = await obtenerFichaJugador(personaId)

    expect(ficha?.equipos.map((e) => e.id).sort()).toEqual([equipoA, equipoB].sort())
  })

  it('sin ningún equipo, devuelve la lista vacía', async () => {
    const personaId = await crearPersonaJugadorDePrueba()

    const ficha = await obtenerFichaJugador(personaId)

    expect(ficha?.equipos).toEqual([])
  })

  it('persona inexistente: devuelve null', async () => {
    const ficha = await obtenerFichaJugador(randomUUID())
    expect(ficha).toBeNull()
  })
})
