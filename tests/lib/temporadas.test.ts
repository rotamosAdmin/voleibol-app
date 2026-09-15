import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #248 (Fase 1 del análisis funcional #239): comprueba que el seed
// de la migración deja exactamente una temporada activa por club, y que el
// índice único parcial (no un CHECK, porque la restricción es "a lo sumo una
// fila con activa=true por club_id") impide insertar una segunda.

describe('temporadas', () => {
  it('existe exactamente una temporada activa por club', async () => {
    const { data: clubes, error: errorClub } = await admin.from('clubes').select('id')
    if (errorClub) throw errorClub

    for (const club of clubes ?? []) {
      const { data, error } = await admin
        .from('temporadas')
        .select('id')
        .eq('club_id', club.id)
        .eq('activa', true)
      if (error) throw error
      expect(data, `club ${club.id} sin exactamente una temporada activa`).toHaveLength(1)
    }
  })

  it('rechaza una segunda temporada activa para el mismo club', async () => {
    const { error } = await admin
      .from('temporadas')
      .insert({ nombre: '2027/2028', fecha_inicio: '2027-09-01', fecha_fin: '2028-06-30', activa: true })

    expect(error).not.toBeNull()
  })
})

describe('equipos.temporada_id', () => {
  it('issue #249: un equipo nuevo, creado sin indicar temporada, queda en la temporada activa por defecto', async () => {
    const { data: temporadaActiva } = await admin.from('temporadas').select('id').eq('activa', true).single()
    expect(temporadaActiva).toBeTruthy()

    const nombre = `Equipo de prueba ${randomUUID()}`
    const { data: equipo, error } = await admin.from('equipos').insert({ nombre }).select('id, temporada_id').single()
    if (error || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
    limpieza.equipo(equipo.id as string)

    expect(equipo.temporada_id).toBe(temporadaActiva!.id)
  })
})
