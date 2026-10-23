import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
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

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(opciones: { tipoLiga?: string | null; categoria?: string | null } = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    tipo_liga: opciones.tipoLiga ?? null,
    categoria: opciones.categoria ?? null,
  })
  limpieza.equipo(id)
  return id
}

// Sembrado por la migración de la #357 — mismo helper que
// tests/lib/obtenerClasificaciones.test.ts.
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(
  equipoId: string,
  grupo: string | null,
  opciones: { tipoCompeticion?: string | null } = {}
): Promise<string> {
  const proveedorId = await obtenerProveedorManualId()
  const { data, error } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: proveedorId,
      external_id: `manual-${randomUUID()}`,
      grupo,
      tipo_competicion: opciones.tipoCompeticion ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

async function crearPartidoDePrueba(opciones: {
  equipoId: string
  canchaId?: string | null
  competicionId?: string | null
  fechaHoraISO: string
  rival?: string
  esLocal?: boolean
  lugar?: string | null
  direccion?: string | null
  estado?: string
}): Promise<string> {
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
    direccion: opciones.direccion ?? null,
    competicion_id: opciones.competicionId ?? null,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })

  return evento!.id as string
}

async function crearDeportistaDePrueba(equipoId: string): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  return usuarioId
}

describe('obtenerProximoPartidoDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerProximoPartidoDeportista([], usuarioPruebaId)).toBeNull()
  })

  it('devuelve el próximo partido local no cancelado, con instalación propia', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '18:00'),
      rival: 'Leganés',
      esLocal: true,
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ rival: 'Leganés', esLocal: true })
    expect(proximo!.canchaNombre).toBeTruthy()
    expect(proximo!.pabellonNombre).toBeTruthy()
  })

  it('un partido de visitante no rellena pabellón/cancha propios', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '18:00'),
      rival: 'Torrejón',
      esLocal: false,
      lugar: 'Polideportivo de Torrejón',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ lugar: 'Polideportivo de Torrejón', pabellonNombre: null, canchaNombre: null })
  })

  it('issue #438: un partido de visitante devuelve su dirección si se conoce', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '18:00'),
      rival: 'Torrejón',
      esLocal: false,
      lugar: 'Polideportivo de Torrejón',
      direccion: 'Calle Falsa 123, Torrejón',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ direccion: 'Calle Falsa 123, Torrejón' })
  })

  it('issue #438: un partido de visitante sin dirección conocida la devuelve null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '18:00'),
      esLocal: false,
      lugar: 'Polideportivo sin dirección conocida',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.direccion).toBeNull()
  })

  it('un partido pasado no se devuelve', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, -1), '10:00') })

    expect(await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)).toBeNull()
  })

  it('un descanso (rival «DESCANSA») se salta a favor del siguiente partido real', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'),
      rival: 'DESCANSA',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 2), '10:00'),
      rival: 'Siguiente',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo?.rival).toBe('Siguiente')
  })

  it('un partido cancelado se salta a favor del siguiente no cancelado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'),
      estado: 'cancelado',
      rival: 'Cancelado',
    })
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 2), '10:00'),
      rival: 'Siguiente',
    })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo?.rival).toBe('Siguiente')
  })

  it('un partido de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00'), rival: 'Ajeno' })

    expect(await obtenerProximoPartidoDeportista([equipoPropio], usuarioPruebaId)).toBeNull()
  })

  it('incluye el eventoId, siempre presente (a diferencia del próximo entrenamiento)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.eventoId).toBeTruthy()
    expect(proximo!.respuestaActual).toBeNull()
  })

  it('issue #437: si el deportista ya respondió, devuelve esa respuesta', async () => {
    const equipoId = await crearEquipoDePrueba()
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const eventoId = await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })
    await admin
      .from('asistencias_evento')
      .insert({ evento_id: eventoId, deportista_id: await personaIdDe(usuarioId), estado: 'rechazado', motivo: 'Lesión', respondido_en: new Date().toISOString() })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioId)

    expect(proximo!.respuestaActual).toEqual({ estado: 'rechazado', motivo: 'Lesión' })
  })

  it('feature #580: con personaDeportistaId devuelve la respuesta de esa persona, no la del usuario conectado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const tutorId = await crearPerfilDePrueba(`tutor-580-${randomUUID()}@test.local`, { rol: 'tutor' })
    limpieza.usuario(tutorId)
    const hijoUsuarioId = await crearDeportistaDePrueba(equipoId)
    // El hijo está vinculado a la familia del tutor (como en /familia):
    // sin ese vínculo, el RLS no le deja ver su asistencia (techdebt #982).
    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    limpieza.familia(familia!.id as string)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: await personaIdDe(tutorId) })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: await personaIdDe(hijoUsuarioId) })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const eventoId = await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })
    await admin.from('asistencias_evento').insert({
      evento_id: eventoId,
      deportista_id: await personaIdDe(hijoUsuarioId),
      estado: 'confirmado',
      respondido_en: new Date().toISOString(),
      respondido_por: tutorId,
    })

    const delHijo = await obtenerProximoPartidoDeportista([equipoId], tutorId, await personaIdDe(hijoUsuarioId))
    const delTutor = await obtenerProximoPartidoDeportista([equipoId], tutorId)

    expect(delHijo!.respuestaActual).toEqual({ estado: 'confirmado', motivo: null })
    expect(delTutor!.respuestaActual).toBeNull()
  })

  it('incluye el tipo de liga y la categoría del equipo (issue #436)', async () => {
    const equipoId = await crearEquipoDePrueba({ tipoLiga: 'federado', categoria: 'cadete' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ tipoLiga: 'federado', categoria: 'cadete' })
  })

  it('sin competición enlazada, competicionGrupo es null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.competicionGrupo).toBeNull()
  })

  it('con competición sincronizada enlazada, devuelve su grupo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, 'Grupo A')
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, competicionId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.competicionGrupo).toBe('Grupo A')
  })

  // Issue #505: proveedorCode viaja junto a competicionGrupo, para poder
  // construir /api/escudos/[proveedor]/[clubIdExterno] — null sin
  // competición enlazada, igual que competicionGrupo.
  it('proveedorCode viaja con la competición enlazada; sin competición, es null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, 'Grupo A')
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, competicionId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.proveedorCode).toBe('manual')

    const equipoSinCompeticion = await crearEquipoDePrueba()
    await crearPartidoDePrueba({ equipoId: equipoSinCompeticion, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const sinCompeticion = await obtenerProximoPartidoDeportista([equipoSinCompeticion], usuarioPruebaId)

    expect(sinCompeticion!.proveedorCode).toBeNull()
  })

  it('issue #538: sin competición enlazada, tipoCompeticion es null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.tipoCompeticion).toBeNull()
  })

  it('issue #538: con competición sincronizada enlazada, devuelve su tipo de competición', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, 'Grupo A', { tipoCompeticion: 'Copa CAM' })
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    await crearPartidoDePrueba({ equipoId, competicionId, fechaHoraISO: construirFechaHora(zona, sumarDias(hoy, 1), '10:00') })

    const proximo = await obtenerProximoPartidoDeportista([equipoId], usuarioPruebaId)

    expect(proximo!.tipoCompeticion).toBe('Copa CAM')
  })
})
