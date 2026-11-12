import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { cargarInicioFamilia, elMasProximo } from '@/lib/familia/cargarInicioFamilia'
import { obtenerHijosFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Feature #1072: parte común de la familia (hoy, lo próximo de todos los
// hijos) y detalle de un solo hijo.

const zona = ZONA_HORARIA_POR_DEFECTO
const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearTutor(): Promise<{ usuarioId: string; personaId: string }> {
  const usuarioId = await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { rol: 'tutor' })
  limpieza.usuario(usuarioId)
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return { usuarioId, personaId: data!.persona_id as string }
}

async function crearEquipo(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearFamilia(tutorPersonaId: string, nombresHijos: string[]): Promise<{ hijoIds: string[]; equipoIds: string[] }> {
  const { data: familia } = await admin.from('familias').insert({}).select('id').single()
  limpieza.familia(familia!.id)
  await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutorPersonaId, es_contacto_principal: true })

  const hijoIds: string[] = []
  const equipoIds: string[] = []
  for (const nombre of nombresHijos) {
    const { data: hijo, error } = await admin.from('personas').insert({ primer_apellido: '', nombre_pila: nombre }).select('id').single()
    if (error || !hijo) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    limpieza.persona(hijo.id)
    const equipoId = await crearEquipo()
    await admin.from('equipo_deportistas').insert({ persona_id: hijo.id, equipo_id: equipoId })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo.id })
    hijoIds.push(hijo.id)
    equipoIds.push(equipoId)
  }
  return { hijoIds, equipoIds }
}

async function crearPartido(equipoId: string, fecha: string, hora: string, rival: string): Promise<void> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, fecha, hora), duracion_minutos: 90 })
    .select('id')
    .single()
  await admin.from('partidos').insert({ evento_id: evento!.id, es_local: true, rival, estado: 'confirmado' })
}

async function cargar(tutor: { usuarioId: string; personaId: string }, opciones: { hijoActivoId?: string; personaTutora?: boolean } = {}) {
  const hijos = await obtenerHijosFamilia(tutor.personaId, tutor.usuarioId)
  return cargarInicioFamilia({
    hijos,
    hijoActivo: hijos.find((h) => h.id === opciones.hijoActivoId) ?? hijos[0],
    personaTutora: opciones.personaTutora ? { personaId: tutor.personaId, nombre: 'Tutora de prueba' } : null,
    inicioSemana: lunesDeLaSemana(hoy),
    usuarioId: tutor.usuarioId,
  })
}

describe('cargarInicioFamilia', () => {
  it('«Hoy» reúne los partidos de hoy de todos los hijos, con el nombre de cada uno', async () => {
    const tutor = await crearTutor()
    const nombreA = `Ane ${randomUUID()}`
    const nombreB = `Jon ${randomUUID()}`
    const { hijoIds, equipoIds } = await crearFamilia(tutor.personaId, [nombreA, nombreB])
    await crearPartido(equipoIds[0], hoy, '12:00', 'Rival de Ane')
    await crearPartido(equipoIds[1], hoy, '10:00', 'Rival de Jon')

    const inicio = await cargar(tutor)

    expect(inicio.hoy.map((a) => [a.tipo, a.hora, a.deportistaId])).toEqual([
      ['partido', '10:00', hijoIds[1]],
      ['partido', '12:00', hijoIds[0]],
    ])
    expect(inicio.hoy[0].deportistaNombre).toContain('Jon')
  })

  it('sin actividades hoy, «Hoy» queda vacío', async () => {
    const tutor = await crearTutor()
    const { equipoIds } = await crearFamilia(tutor.personaId, [`Ane ${randomUUID()}`])
    await crearPartido(equipoIds[0], sumarDias(hoy, 3), '12:00', 'Otro día')

    const inicio = await cargar(tutor)

    expect(inicio.hoy).toEqual([])
  })

  it('el próximo partido es el más cercano de toda la familia y dice de qué hijo es', async () => {
    const tutor = await crearTutor()
    const { hijoIds, equipoIds } = await crearFamilia(tutor.personaId, [`Ane ${randomUUID()}`, `Jon ${randomUUID()}`])
    await crearPartido(equipoIds[0], sumarDias(hoy, 3), '12:00', 'Rival lejano')
    await crearPartido(equipoIds[1], sumarDias(hoy, 2), '12:00', 'Rival cercano')

    const inicio = await cargar(tutor)

    expect(inicio.proximoPartido?.hijoId).toBe(hijoIds[1])
    expect(inicio.proximoPartido?.dato.rival).toBe('Rival cercano')
  })

  it('el detalle es solo el del hijo de la pestaña activa', async () => {
    const tutor = await crearTutor()
    const { hijoIds, equipoIds } = await crearFamilia(tutor.personaId, [`Ane ${randomUUID()}`, `Jon ${randomUUID()}`])
    await crearPartido(equipoIds[0], sumarDias(hoy, 2), '12:00', 'Rival de Ane')
    await crearPartido(equipoIds[1], sumarDias(hoy, 2), '12:00', 'Rival de Jon')

    const inicio = await cargar(tutor, { hijoActivoId: hijoIds[1] })

    expect(inicio.detalle?.partidos.map((p) => p.rival)).toEqual(['Rival de Jon'])
  })

  it('la persona tutora deportista entra en «Hoy» (respondiendo por sí misma), no en lo próximo', async () => {
    const tutor = await crearTutor()
    await crearFamilia(tutor.personaId, [`Ane ${randomUUID()}`])
    const equipoTutora = await crearEquipo()
    await admin.from('equipo_deportistas').insert({ persona_id: tutor.personaId, equipo_id: equipoTutora })
    await crearPartido(equipoTutora, hoy, '20:00', 'Rival de la tutora')
    await crearPartido(equipoTutora, sumarDias(hoy, 1), '20:00', 'Rival de mañana')

    const inicio = await cargar(tutor, { personaTutora: true })

    expect(inicio.hoy).toHaveLength(1)
    expect(inicio.hoy[0]).toMatchObject({ deportistaNombre: 'Tutora de prueba', deportistaId: undefined })
    expect(inicio.proximoPartido).toBeNull()
  })
})

describe('elMasProximo', () => {
  const hijos = [
    { id: 'a', nombre: 'Ane' },
    { id: 'b', nombre: 'Jon' },
  ]

  it('elige el menor por su clave y se salta los hijos sin dato', () => {
    expect(elMasProximo(hijos, ['2026-11-20', '2026-11-14'], (f) => f)).toEqual({ hijoId: 'b', hijoNombre: 'Jon', dato: '2026-11-14' })
    expect(elMasProximo(hijos, [null, '2026-11-14'], (f) => f)?.hijoId).toBe('b')
    expect(elMasProximo(hijos, [null, null], (f: string) => f)).toBeNull()
  })
})
