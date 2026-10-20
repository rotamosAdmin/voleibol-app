import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerMiSemanaDeportista, lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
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

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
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
  canchaId?: string | null
  fechaHoraISO: string
  rival?: string
  estado?: string
}): Promise<string> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: opciones.equipoId, cancha_id: opciones.canchaId ?? null, fecha_hora: opciones.fechaHoraISO, duracion_minutos: 90 })
    .select('id')
    .single()

  await admin.from('partidos').insert({
    evento_id: evento!.id,
    es_local: true,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })

  return evento!.id as string
}

function inicioDeEstaSemana(): string {
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  return lunesDeLaSemana(hoy)
}

describe('obtenerMiSemanaDeportista', () => {
  it('sin equipoIds, devuelve los 7 días marcados como "ninguno" sin consultar', async () => {
    const { dias } = await obtenerMiSemanaDeportista([], inicioDeEstaSemana(), usuarioPruebaId)

    expect(dias).toHaveLength(7)
    expect(dias.every((d) => d.entrenamientoEstado === 'ninguno' && d.partidoEstado === 'ninguno')).toBe(true)
  })

  it('marca esHoy en exactamente un día de la semana actual', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioDeEstaSemana(), usuarioPruebaId)

    expect(dias.filter((d) => d.esHoy)).toHaveLength(1)
  })

  it('un horario recurrente sin sesión materializada cuenta como entrenamiento activo', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1, // lunes
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioPruebaId)

    const lunes = dias[0]
    expect(lunes.entrenamientoEstado).toBe('activo')
    expect(lunes.entrenamientoDetalle).toMatchObject({ equipoId })
    expect(lunes.partidoEstado).toBe('ninguno')
  })

  it('una ocurrencia recurrente cancelada marca el día como cancelado, no ninguno', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00', duracion_minutos: 90, vigente_desde: '2020-01-01' })
      .select('id')
      .single()
    await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: horario!.id,
      fecha: inicioSemana,
      motivo: 'otros',
    })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioPruebaId)

    expect(dias[0].entrenamientoEstado).toBe('cancelado')
  })

  it('un partido esa semana marca el día como partido activo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 5), '18:00'), rival: 'Leganés' })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioPruebaId)

    expect(dias[5].partidoEstado).toBe('activo')
    expect(dias[5].partidoDetalle).toMatchObject({ rival: 'Leganés' })
    expect(dias[5].entrenamientoEstado).toBe('ninguno')
  })

  it('un partido cancelado marca el día como cancelado (se sigue mostrando, no desaparece)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 5), '18:00'), estado: 'cancelado' })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioPruebaId)

    expect(dias[5].partidoEstado).toBe('cancelado')
    expect(dias[5].partidoDetalle).not.toBeNull()
  })

  it('un día con entrenamiento y partido a la vez devuelve ambos estados activos', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 2, // martes
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 1), '18:00') })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioPruebaId)

    expect(dias[1]).toMatchObject({ entrenamientoEstado: 'activo', partidoEstado: 'activo' })
  })

  it('un partido de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    await crearPartidoDePrueba({ equipoId: equipoAjeno, fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 5), '18:00') })

    const { dias } = await obtenerMiSemanaDeportista([equipoPropio], inicioSemana, usuarioPruebaId)

    expect(dias[5].partidoEstado).toBe('ninguno')
  })

  it('issue #437: si el deportista ya respondió a un partido, el detalle incluye esa respuesta', async () => {
    const equipoId = await crearEquipoDePrueba()
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    const inicioSemana = inicioDeEstaSemana()
    const eventoId = await crearPartidoDePrueba({ equipoId, fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 5), '18:00') })
    await admin
      .from('asistencias_evento')
      .insert({ evento_id: eventoId, deportista_id: await personaIdDe(usuarioId), estado: 'confirmado', motivo: null, respondido_en: new Date().toISOString() })

    const { dias } = await obtenerMiSemanaDeportista([equipoId], inicioSemana, usuarioId)

    expect(dias[5].partidoDetalle?.respuestaActual).toEqual({ estado: 'confirmado', motivo: null })
  })
})
