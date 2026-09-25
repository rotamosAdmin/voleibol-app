import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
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

function diaSemanaDe(fechaISO: string): number {
  return new Date(`${fechaISO}T12:00:00`).getDay()
}

describe('obtenerProximoEntrenamientoDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerProximoEntrenamientoDeportista([])).toBeNull()
  })

  it('sin ningún horario ni puntual en la ventana, devuelve null', async () => {
    const equipoId = await crearEquipoDePrueba()
    expect(await obtenerProximoEntrenamientoDeportista([equipoId])).toBeNull()
  })

  it('encuentra el próximo horario recurrente (mañana)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(manana),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId])

    expect(proximo).toMatchObject({ fecha: manana, horaInicio: '10:00', equipoId, esPuntual: false })
    expect(proximo!.canchaNombre).toBeTruthy()
    // Issue #458: una ocurrencia futura de un horario recurrente no tiene
    // `eventos` propio hasta que el entrenador visita su Inicio ese día.
    expect(proximo!.eventoId).toBeNull()
  })

  it('un horario recurrente ya materializado sí devuelve eventoId', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const dentroDeUnaHora = new Date(Date.now() + 60 * 60 * 1000)
    const horaFutura = dentroDeUnaHora.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Madrid',
    })
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemanaDe(hoy),
        hora_inicio: horaFutura,
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horario!.id,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(hoy, horaFutura),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId])

    expect(proximo).toMatchObject({ fecha: hoy, equipoId, esPuntual: false, eventoId: evento!.id })
  })

  it('salta una ocurrencia cancelada y encuentra la siguiente semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    const semanaSiguiente = sumarDias(manana, 7)
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemanaDe(manana),
        hora_inicio: '10:00',
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: horario!.id,
      fecha: manana,
      motivo: 'otros',
    })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId])

    expect(proximo?.fecha).toBe(semanaSiguiente)
  })

  it('un entrenamiento puntual más cercano que el recurrente gana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    // Día del recurrente deliberadamente distinto del de hoy/pasado mañana
    // (+4 no es múltiplo de 7 ni coincide con +2): si compartiera día de la
    // semana con "hoy" o con el puntual, la proyección semanal del horario
    // caería antes de tiempo y falsearía la comparación de esta prueba.
    const diaLejano = sumarDias(hoy, 4)
    const pasadoManana = sumarDias(hoy, 2)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(diaLejano),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    const { data: eventoPuntual } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(pasadoManana, '09:00'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoPuntual!.id, estado: 'pendiente' })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId])

    expect(proximo).toMatchObject({ fecha: pasadoManana, esPuntual: true, equipoId, eventoId: eventoPuntual!.id })
  })

  it('un entrenamiento puntual cancelado no se devuelve', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const pasadoManana = sumarDias(hoy, 2)
    const { data: eventoPuntual } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(pasadoManana, '09:00'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoPuntual!.id, estado: 'cancelada' })

    expect(await obtenerProximoEntrenamientoDeportista([equipoId])).toBeNull()
  })

  it('un horario de otro equipo no aparece', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoAjeno,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(manana),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    expect(await obtenerProximoEntrenamientoDeportista([equipoPropio])).toBeNull()
  })
})
