import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerHijosFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { admin, usuarioDePersonaDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #583 (RLS real): la lectura corre en nombre de la propia cuenta del tutor.
const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPersonaDePrueba(rol: 'tutor' | 'deportista', fechaNacimiento: string | null = null): Promise<string> {
  const nombre = `Persona de prueba ${randomUUID()}`
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ nombre_pila: nombre, primer_apellido: '', fecha_nacimiento: fechaNacimiento })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(persona.id as string)

  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: persona.id, rol })
  if (errorRol) throw new Error(`No se pudo asignar el rol ${rol}: ${errorRol.message}`)

  return persona.id as string
}

// Crea la familia de un tutor (issue #302: la unidad familiar es su propia
// tabla, separada del rol de la persona) y devuelve su familia_id.
async function crearFamiliaDePrueba(personaTutorId: string): Promise<string> {
  const { data: familia, error } = await admin.from('familias').insert({}).select('id').single()
  if (error || !familia) throw new Error(`No se pudo crear la familia de prueba: ${error?.message}`)
  limpieza.familia(familia.id as string)

  const { error: errorTutor } = await admin
    .from('familia_tutores')
    .insert({ familia_id: familia.id, persona_id: personaTutorId, es_contacto_principal: true })
  if (errorTutor) throw new Error(`No se pudo vincular el tutor a la familia: ${errorTutor.message}`)

  return familia.id as string
}

async function vincular(familiaId: string, personaDeportistaId: string): Promise<void> {
  const { error } = await admin
    .from('familiares_deportista')
    .insert({ familia_id: familiaId, persona_deportista_id: personaDeportistaId })
  if (error) throw new Error(`No se pudo vincular: ${error.message}`)
}

async function crearEquipoDePrueba(nombre: string): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

describe('obtenerHijosFamilia', () => {
  it('una familia vinculada a dos deportistas ve ambos con sus equipos activos', async () => {
    const tutorId = await crearPersonaDePrueba('tutor')
    const familiaId = await crearFamiliaDePrueba(tutorId)
    const hijoA = await crearPersonaDePrueba('deportista', '2012-03-10')
    const hijoB = await crearPersonaDePrueba('deportista', '2014-07-22')
    const equipoA = await crearEquipoDePrueba(`Equipo A ${randomUUID()}`)
    const equipoB = await crearEquipoDePrueba(`Equipo B ${randomUUID()}`)

    await vincular(familiaId, hijoA)
    await vincular(familiaId, hijoB)
    await admin.from('equipo_deportistas').insert({ persona_id: hijoA, equipo_id: equipoA })
    await admin.from('equipo_deportistas').insert({ persona_id: hijoB, equipo_id: equipoB })

    const hijos = await obtenerHijosFamilia(tutorId, await usuarioDePersonaDePrueba(tutorId))

    expect(hijos.map((h) => h.id).sort()).toEqual([hijoA, hijoB].sort())
    expect(hijos.find((h) => h.id === hijoA)?.equipos.map((e) => e.id)).toEqual([equipoA])
    expect(hijos.find((h) => h.id === hijoB)?.equipos.map((e) => e.id)).toEqual([equipoB])
  })

  it('un alta duplicada (el mismo tutor y el mismo hijo en dos familias, #1076) no repite al hijo', async () => {
    const tutorId = await crearPersonaDePrueba('tutor')
    const hijo = await crearPersonaDePrueba('deportista', '2013-01-15')
    await vincular(await crearFamiliaDePrueba(tutorId), hijo)
    await vincular(await crearFamiliaDePrueba(tutorId), hijo)

    const hijos = await obtenerHijosFamilia(tutorId, await usuarioDePersonaDePrueba(tutorId))

    expect(hijos.map((h) => h.id)).toEqual([hijo])
  })

  it('no ve un deportista que no está vinculado a ella', async () => {
    const tutorId = await crearPersonaDePrueba('tutor')
    const familiaId = await crearFamiliaDePrueba(tutorId)
    const hijoVinculado = await crearPersonaDePrueba('deportista')
    const deportistaAjeno = await crearPersonaDePrueba('deportista')

    await vincular(familiaId, hijoVinculado)

    const hijos = await obtenerHijosFamilia(tutorId, await usuarioDePersonaDePrueba(tutorId))

    expect(hijos.map((h) => h.id)).toEqual([hijoVinculado])
    expect(hijos.map((h) => h.id)).not.toContain(deportistaAjeno)
  })

  it('sin ningún hijo vinculado, devuelve la lista vacía', async () => {
    const tutorId = await crearPersonaDePrueba('tutor')
    await crearFamiliaDePrueba(tutorId)

    const hijos = await obtenerHijosFamilia(tutorId, await usuarioDePersonaDePrueba(tutorId))

    expect(hijos).toEqual([])
  })

  it('dos tutores de la misma familia ven los mismos hijos', async () => {
    const tutorAId = await crearPersonaDePrueba('tutor')
    const familiaId = await crearFamiliaDePrueba(tutorAId)
    const tutorBId = await crearPersonaDePrueba('tutor')
    const { error } = await admin.from('familia_tutores').insert({ familia_id: familiaId, persona_id: tutorBId })
    if (error) throw new Error(`No se pudo vincular el segundo tutor: ${error.message}`)
    const hijo = await crearPersonaDePrueba('deportista')

    await vincular(familiaId, hijo)

    const hijosDeA = await obtenerHijosFamilia(tutorAId, await usuarioDePersonaDePrueba(tutorAId))
    const hijosDeB = await obtenerHijosFamilia(tutorBId, await usuarioDePersonaDePrueba(tutorBId))

    expect(hijosDeA.map((h) => h.id)).toEqual([hijo])
    expect(hijosDeB.map((h) => h.id)).toEqual([hijo])
  })
})
