import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { admin, crearPerfilDePrueba, personaIdDe, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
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
  competicionId?: string | null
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
    competicion_id: opciones.competicionId ?? null,
    es_local: true,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
    sets_favor: opciones.setsFavor ?? null,
    sets_contra: opciones.setsContra ?? null,
  })
  return evento!.id as string
}

// Sembrado por la migración de la #357 — mismo helper que obtenerResultados.test.ts.
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(equipoId: string, opciones: { tipoCompeticion?: string | null } = {}): Promise<string> {
  const proveedorId = await obtenerProveedorManualId()
  const { data, error } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: proveedorId,
      external_id: `manual-${randomUUID()}`,
      tipo_competicion: opciones.tipoCompeticion ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

describe('obtenerCalendarioPartidosDeportista', () => {
  it('sin equipoIds, devuelve la lista vacía sin consultar', async () => {
    expect(await obtenerCalendarioPartidosDeportista([], usuarioPruebaId)).toEqual([])
  })

  it('incluye partidos pasados, futuros y cancelados, ordenados por fecha', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 2), '10:00'), rival: 'Futuro' })
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, -2), '10:00'), rival: 'Pasado' })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'),
      rival: 'Cancelado',
      estado: 'cancelado',
    })

    const partidos = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partidos.map((p) => p.rival)).toEqual(['Pasado', 'Cancelado', 'Futuro'])
  })

  it('un partido de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'), rival: 'Ajeno' })

    expect(await obtenerCalendarioPartidosDeportista([equipoPropio], usuarioPruebaId)).toEqual([])
  })

  it('issue #444: incluye eventoId y el tipo de liga del equipo', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partido.eventoId).toBeTruthy()
    expect(partido.tipoLiga).toBe('federado')
  })

  it('issue #444: un partido finalizado con marcador devuelve setsFavor/setsContra', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, -1), '10:00'),
      estado: 'finalizado',
      setsFavor: 3,
      setsContra: 1,
    })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partido).toMatchObject({ setsFavor: 3, setsContra: 1 })
  })

  it('issue #444: un partido futuro sin resultado devuelve setsFavor/setsContra null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partido).toMatchObject({ setsFavor: null, setsContra: null })
  })

  it('issue #444: si el deportista ya respondió a un partido, devuelve esa respuesta', async () => {
    const equipoId = await crearEquipoDePrueba()
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const eventoId = await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })
    await admin
      .from('asistencias_evento')
      .insert({ evento_id: eventoId, deportista_id: await personaIdDe(usuarioId), estado: 'confirmado', respondido_en: new Date().toISOString() })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioId)

    expect(partido.respuestaActual).toEqual({ estado: 'confirmado', motivo: null })
  })

  it('issue #538: sin competición enlazada, tipoCompeticion es null', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partido.tipoCompeticion).toBeNull()
  })

  it('issue #538: con competición sincronizada enlazada, devuelve su tipo de competición', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado' })
    const competicionId = await crearCompeticionDePrueba(equipoId, { tipoCompeticion: 'Copa CAM' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, competicionId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const [partido] = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partido.tipoCompeticion).toBe('Copa CAM')
  })

  it('issue #538: dos partidos del mismo equipo en competiciones distintas devuelven cada uno su propio tipoCompeticion', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado' })
    const competicionA = await crearCompeticionDePrueba(equipoId, { tipoCompeticion: 'Federadas' })
    const competicionB = await crearCompeticionDePrueba(equipoId, { tipoCompeticion: 'Copa CAM' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      competicionId: competicionA,
      rival: 'Liga',
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'),
    })
    await crearPartidoDePrueba({
      equipoId,
      competicionId: competicionB,
      rival: 'Copa',
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 2), '10:00'),
    })

    const partidos = await obtenerCalendarioPartidosDeportista([equipoId], usuarioPruebaId)

    expect(partidos.find((p) => p.rival === 'Liga')?.tipoCompeticion).toBe('Federadas')
    expect(partidos.find((p) => p.rival === 'Copa')?.tipoCompeticion).toBe('Copa CAM')
  })
})
