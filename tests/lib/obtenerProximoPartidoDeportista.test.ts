import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearPartidoDePrueba(opciones: {
  equipoId: string
  canchaId?: string | null
  fechaHoraISO: string
  rival?: string
  esLocal?: boolean
  lugar?: string | null
  estado?: string
}): Promise<void> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({
      tipo: 'partido',
      equipo_id: opciones.equipoId,
      cancha_id: opciones.canchaId ?? null,
      fecha_hora: opciones.fechaHoraISO,
      duracion_minutos: 90,
    })
    .select('id')
    .single()

  await admin.from('partidos').insert({
    evento_id: evento!.id,
    es_local: opciones.esLocal ?? true,
    lugar: opciones.lugar ?? null,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })
}

describe('obtenerProximoPartidoDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerProximoPartidoDeportista([])).toBeNull()
  })

  it('devuelve el próximo partido local no cancelado, con instalación propia', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '18:00'),
      rival: 'Leganés',
      esLocal: true,
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId])

    expect(proximo).toMatchObject({ rival: 'Leganés', esLocal: true })
    expect(proximo!.canchaNombre).toBeTruthy()
    expect(proximo!.pabellonNombre).toBeTruthy()
  })

  it('un partido de visitante no rellena pabellón/cancha propios', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '18:00'),
      rival: 'Torrejón',
      esLocal: false,
      lugar: 'Polideportivo de Torrejón',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId])

    expect(proximo).toMatchObject({ lugar: 'Polideportivo de Torrejón', pabellonNombre: null, canchaNombre: null })
  })

  it('un partido pasado no se devuelve', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, -1), '10:00') })

    expect(await obtenerProximoPartidoDeportista([equipoId])).toBeNull()
  })

  it('un partido cancelado se salta a favor del siguiente no cancelado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00'),
      estado: 'cancelado',
      rival: 'Cancelado',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, 2), '10:00'),
      rival: 'Siguiente',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId])

    expect(proximo?.rival).toBe('Siguiente')
  })

  it('un partido de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00'), rival: 'Ajeno' })

    expect(await obtenerProximoPartidoDeportista([equipoPropio])).toBeNull()
  })
})
