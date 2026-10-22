import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import { fechaHoyEnZonaClub, construirFechaHora, horaAhoraEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Equipos del entrenador que consulta, como en su dashboard: el RLS solo le
// deja ver las asistencias de sus equipos (techdebt #982).
async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: usuarioPruebaId })
  limpieza.equipo(id)
  return id
}

async function crearEventoDeHoyDePrueba(equipoId: string, opciones: { estado?: string } = {}): Promise<string> {
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const { data, error } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: equipoId,
      fecha_hora: construirFechaHora(zona, fechaISO, horaAhoraEnZonaClub(zona)),
      estado: opciones.estado ?? 'pendiente',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  return data.id as string
}

async function darDeAltaDeportistaDePrueba(equipoId: string): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return usuario!.persona_id as string
}

async function responderAsistenciaDePrueba(eventoId: string, deportistaId: string, estado: 'confirmado' | 'rechazado') {
  const { error } = await admin
    .from('asistencias_evento')
    .insert({ evento_id: eventoId, deportista_id: deportistaId, estado, respondido_en: new Date().toISOString() })
  if (error) throw new Error(`No se pudo registrar la asistencia de prueba: ${error.message}`)
}

describe('obtenerResumenAsistenciaEntrenador', () => {
  it('sin equipos, devuelve el resumen a cero sin consultar la base', async () => {
    expect(await obtenerResumenAsistenciaEntrenador([], usuarioPruebaId)).toEqual({
      confirmadas: 0,
      noAsisten: 0,
      pendientes: 0,
      eventos: [],
    })
  })

  it('agrega confirmadas/no asisten/pendientes de los eventos de hoy de los equipos indicados', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDeHoyDePrueba(equipoId)

    const confirmada1 = await darDeAltaDeportistaDePrueba(equipoId)
    const confirmada2 = await darDeAltaDeportistaDePrueba(equipoId)
    const rechazada = await darDeAltaDeportistaDePrueba(equipoId)
    await darDeAltaDeportistaDePrueba(equipoId) // sin responder — pendiente

    await responderAsistenciaDePrueba(eventoId, confirmada1, 'confirmado')
    await responderAsistenciaDePrueba(eventoId, confirmada2, 'confirmado')
    await responderAsistenciaDePrueba(eventoId, rechazada, 'rechazado')

    const resumen = await obtenerResumenAsistenciaEntrenador([equipoId], usuarioPruebaId)

    expect(resumen.confirmadas).toBe(2)
    expect(resumen.noAsisten).toBe(1)
    expect(resumen.pendientes).toBe(1)
    expect(resumen.eventos).toHaveLength(1)
    expect(resumen.eventos[0]).toMatchObject({
      eventoId,
      equipoId,
      confirmados: 2,
      noAsisten: 1,
      pendientes: 1,
      totalRoster: 4,
    })
  })

  it('excluye los eventos cancelados', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearEventoDeHoyDePrueba(equipoId, { estado: 'cancelado' })

    const resumen = await obtenerResumenAsistenciaEntrenador([equipoId], usuarioPruebaId)

    expect(resumen.eventos).toHaveLength(0)
  })
})
