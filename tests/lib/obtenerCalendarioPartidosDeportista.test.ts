import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(opciones: { tipoLiga?: string | null } = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}`, tipo_liga: opciones.tipoLiga ?? null })
  limpieza.equipo(id)
  return id
}

async function crearDeportistaDePrueba(equipoId: string): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  return usuarioId
}

async function crearPartidoDePrueba(opciones: {
  equipoId: string
  fechaHoraISO: string
  rival?: string
  estado?: string
  setsFavor?: number | null
  setsContra?: number | null
}): Promise<string> {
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
    sets_favor: opciones.setsFavor ?? null,
    sets_contra: opciones.setsContra ?? null,
  })
  return evento!.id as string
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

  it('issue #444: incluye eventoId y el tipo de liga del equipo', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId])

    expect(partido.eventoId).toBeTruthy()
    expect(partido.tipoLiga).toBe('federado')
  })

  it('issue #444: un partido finalizado con marcador devuelve setsFavor/setsContra', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(sumarDias(hoy, -1), '10:00'),
      estado: 'finalizado',
      setsFavor: 3,
      setsContra: 1,
    })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId])

    expect(partido).toMatchObject({ setsFavor: 3, setsContra: 1 })
  })

  it('issue #444: un partido futuro sin resultado devuelve setsFavor/setsContra null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId])

    expect(partido).toMatchObject({ setsFavor: null, setsContra: null })
  })

  it('issue #444: si el deportista ya respondió a un partido, devuelve esa respuesta', async () => {
    const equipoId = await crearEquipoDePrueba()
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const eventoId = await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(sumarDias(hoy, 1), '10:00') })
    await admin
      .from('asistencias_evento')
      .insert({ evento_id: eventoId, deportista_id: usuarioId, estado: 'confirmado', respondido_en: new Date().toISOString() })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioId)

    expect(partido.respuestaActual).toEqual({ estado: 'confirmado', motivo: null })
  })
})
