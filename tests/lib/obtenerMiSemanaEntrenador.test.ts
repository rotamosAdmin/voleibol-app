import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerMiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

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

async function crearEquipoDePrueba(nombre = `Equipo de prueba ${randomUUID()}`): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre })
  limpieza.equipo(id)
  return id
}

async function crearPartidoDePrueba(equipoId: string, fechaHoraISO: string, opciones: { rival?: string; estado?: string } = {}) {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: fechaHoraISO, duracion_minutos: 90 })
    .select('id')
    .single()
  await admin.from('partidos').insert({
    evento_id: evento!.id,
    es_local: true,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })
}

function inicioDeEstaSemana(): string {
  return lunesDeLaSemana(fechaHoyEnZonaClub(zona).fechaISO)
}

describe('obtenerMiSemanaEntrenador', () => {
  it('sin equipos, devuelve los 7 días sin eventos y marca hoy', async () => {
    const inicioSemana = inicioDeEstaSemana()

    const semana = await obtenerMiSemanaEntrenador([], inicioSemana, usuarioPruebaId)

    expect(semana.inicioSemana).toBe(inicioSemana)
    expect(semana.dias.map((d) => d.fecha)).toEqual(Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i)))
    expect(semana.dias.every((d) => d.eventos.length === 0)).toBe(true)
    expect(semana.dias.filter((d) => d.esHoy)).toHaveLength(1)
  })

  it('lista todos los entrenamientos y partidos de todos sus equipos, por hora, con los cancelados marcados', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoA = await crearEquipoDePrueba('Cadete Negro prueba')
    const equipoB = await crearEquipoDePrueba('Juvenil Verde prueba')
    const equipoAjeno = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const martes = sumarDias(inicioSemana, 1)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoA,
      cancha_id: canchaId,
      dia_semana: 2, // martes
      hora_inicio: '16:30',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    await crearPartidoDePrueba(equipoB, construirFechaHora(zona, martes, '19:00'), { rival: 'Torrejón' })
    await crearPartidoDePrueba(equipoB, construirFechaHora(zona, martes, '10:00'), { rival: 'Getafe', estado: 'cancelado' })
    await crearPartidoDePrueba(equipoAjeno, construirFechaHora(zona, martes, '12:00'))

    const { dias } = await obtenerMiSemanaEntrenador([equipoA, equipoB], inicioSemana, usuarioPruebaId)

    expect(dias[1].eventos).toEqual([
      expect.objectContaining({ tipo: 'partido', horaInicio: '10:00', rival: 'Getafe', cancelado: true }),
      expect.objectContaining({ tipo: 'entrenamiento', horaInicio: '16:30', equipoNombre: 'Cadete Negro prueba', cancelado: false }),
      expect.objectContaining({ tipo: 'partido', horaInicio: '19:00', equipoNombre: 'Juvenil Verde prueba', rival: 'Torrejón', cancelado: false }),
    ])
    expect(dias[0].eventos).toEqual([])
  })
})
