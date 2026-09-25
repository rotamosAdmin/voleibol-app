import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearPartidoDePrueba(opciones: { equipoId: string; fechaHoraISO: string; rival?: string; estado?: string }): Promise<void> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: opciones.equipoId, fecha_hora: opciones.fechaHoraISO, duracion_minutos: 90 })
    .select('id')
    .single()
  await admin.from('partidos').insert({
    evento_id: evento!.id,
    es_local: true,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })
}

describe('obtenerCalendarioPartidosDeportista', () => {
  it('sin equipoIds, devuelve la lista vacía sin consultar', async () => {
    expect(await obtenerCalendarioPartidosDeportista([])).toEqual([])
  })

  it('incluye partidos pasados, futuros y cancelados, ordenados por fecha', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, 2), '10:00'), rival: 'Futuro' })
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, -2), '10:00'), rival: 'Pasado' })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00'),
      rival: 'Cancelado',
      estado: 'cancelado',
    })

    const partidos = await obtenerCalendarioPartidosDeportista([equipoId])

    expect(partidos.map((p) => p.rival)).toEqual(['Pasado', 'Cancelado', 'Futuro'])
  })

  it('un partido de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00'), rival: 'Ajeno' })

    expect(await obtenerCalendarioPartidosDeportista([equipoPropio])).toEqual([])
  })
})
