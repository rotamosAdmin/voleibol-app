import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerHijosFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPersonaDePrueba(rol: 'familia' | 'jugador', fechaNacimiento: string | null = null): Promise<string> {
  const nombre = `Persona de prueba ${randomUUID()}`
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ nombre, fecha_nacimiento: fechaNacimiento })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)

  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: persona.id, rol })
  if (errorRol) throw new Error(`No se pudo asignar el rol ${rol}: ${errorRol.message}`)

  return persona.id as string
}

async function vincular(personaFamiliaId: string, personaJugadorId: string): Promise<void> {
  const { error } = await admin
    .from('familiares_jugador')
    .insert({ persona_familia_id: personaFamiliaId, persona_jugador_id: personaJugadorId })
  if (error) throw new Error(`No se pudo vincular: ${error.message}`)
}

async function crearEquipoDePrueba(nombre: string): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

describe('obtenerHijosFamilia', () => {
  it('una familia vinculada a dos jugadores ve ambos con sus equipos activos', async () => {
    const familiaId = await crearPersonaDePrueba('familia')
    const hijoA = await crearPersonaDePrueba('jugador', '2012-03-10')
    const hijoB = await crearPersonaDePrueba('jugador', '2014-07-22')
    const equipoA = await crearEquipoDePrueba(`Equipo A ${randomUUID()}`)
    const equipoB = await crearEquipoDePrueba(`Equipo B ${randomUUID()}`)

    await vincular(familiaId, hijoA)
    await vincular(familiaId, hijoB)
    await admin.from('equipo_jugadores').insert({ persona_id: hijoA, equipo_id: equipoA })
    await admin.from('equipo_jugadores').insert({ persona_id: hijoB, equipo_id: equipoB })

    const hijos = await obtenerHijosFamilia(familiaId)

    expect(hijos.map((h) => h.id).sort()).toEqual([hijoA, hijoB].sort())
    expect(hijos.find((h) => h.id === hijoA)?.equipos.map((e) => e.id)).toEqual([equipoA])
    expect(hijos.find((h) => h.id === hijoB)?.equipos.map((e) => e.id)).toEqual([equipoB])
  })

  it('no ve un jugador que no está vinculado a ella', async () => {
    const familiaId = await crearPersonaDePrueba('familia')
    const hijoVinculado = await crearPersonaDePrueba('jugador')
    const jugadorAjeno = await crearPersonaDePrueba('jugador')

    await vincular(familiaId, hijoVinculado)

    const hijos = await obtenerHijosFamilia(familiaId)

    expect(hijos.map((h) => h.id)).toEqual([hijoVinculado])
    expect(hijos.map((h) => h.id)).not.toContain(jugadorAjeno)
  })

  it('sin ningún hijo vinculado, devuelve la lista vacía', async () => {
    const familiaId = await crearPersonaDePrueba('familia')

    const hijos = await obtenerHijosFamilia(familiaId)

    expect(hijos).toEqual([])
  })
})
