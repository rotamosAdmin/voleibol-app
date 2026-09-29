import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerProximosPartidosEntrenador } from '@/lib/entrenador/obtenerProximosPartidosEntrenador'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(opciones: { entrenadorId?: string } = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorId ?? null,
  })
  limpieza.equipo(id)
  return id
}

async function crearPartidoDePrueba(opciones: {
  equipoId: string
  fechaHoraISO: string
  rival?: string
  esLocal?: boolean
  estado?: string
}): Promise<string> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: opciones.equipoId, fecha_hora: opciones.fechaHoraISO, duracion_minutos: 90 })
    .select('id')
    .single()

  const { data: partido } = await admin
    .from('partidos')
    .insert({
      evento_id: evento!.id,
      es_local: opciones.esLocal ?? true,
      rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
      estado: opciones.estado ?? 'confirmado',
    })
    .select('id')
    .single()

  return partido!.id as string
}

describe('obtenerProximosPartidosEntrenador', () => {
  it('sin equipoIds, devuelve un array vacío sin consultar', async () => {
    expect(await obtenerProximosPartidosEntrenador([])).toEqual([])
  })

  it('devuelve los próximos partidos (no cancelados) de los equipos indicados, ordenados por fecha, máximo 2', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()

    const p1 = await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '18:00'),
      rival: 'Leganés',
    })
    const p2 = await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 2), '12:00'),
      rival: 'Torrejón',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 3), '12:00'),
      rival: 'Fuera de límite',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, -1), '12:00'),
      rival: 'Ya jugado',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00'),
      rival: 'Cancelado',
      estado: 'cancelado',
    })

    const partidos = await obtenerProximosPartidosEntrenador([equipoId])

    expect(partidos.map((p) => p.id)).toEqual([p1, p2])
    expect(partidos[0].rival).toBe('Leganés')
  })

  it('no incluye partidos de equipos ajenos', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()

    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '18:00') })

    expect(await obtenerProximosPartidosEntrenador([equipoPropio])).toEqual([])
  })
})
