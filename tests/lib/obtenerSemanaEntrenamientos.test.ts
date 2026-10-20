import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerSemanaEntrenamientos, lunesDeLaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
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

// Regresión del hallazgo central de la issue #328: `eventos` solo tiene fila
// para sesiones ya materializadas (hoy, y solo si el entrenador visitó su
// Inicio — lib/generarSesiones.ts), así que un horario recurrente sin
// sesión materializada todavía debe seguir apareciendo — igual que ya hace
// app/entrenador/cuadrante, del que esta función reutiliza el criterio.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

function inicioDeEstaSemana(): string {
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  return lunesDeLaSemana(hoy)
}

describe('obtenerSemanaEntrenamientos', () => {
  it('un horario recurrente sin sesión materializada aparece igualmente (patrón de Cuadrante)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1, // lunes
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { dias, error } = await obtenerSemanaEntrenamientos([equipoId], inicioDeEstaSemana(), usuarioPruebaId)

    expect(error).toBeNull()
    expect(contieneTexto(dias, nombreEquipo)).toBe(true)
  })

  it('un equipo fuera de la lista de equipoIds no aparece', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoPropio = randomUUID()
    const equipoAjeno = randomUUID()
    const nombreAjeno = `Equipo ajeno ${equipoAjeno}`
    await admin.from('equipos').insert({ id: equipoPropio, nombre: `Equipo propio ${equipoPropio}` })
    await admin.from('equipos').insert({ id: equipoAjeno, nombre: nombreAjeno })
    limpieza.equipo(equipoPropio)
    limpieza.equipo(equipoAjeno)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoAjeno,
      cancha_id: canchaId,
      dia_semana: 1,
      hora_inicio: '11:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { dias } = await obtenerSemanaEntrenamientos([equipoPropio], inicioDeEstaSemana(), usuarioPruebaId)

    expect(contieneTexto(dias, nombreAjeno)).toBe(false)
  })

  it('una sesión ya materializada y cancelada se refleja como cancelada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const inicioSemana = inicioDeEstaSemana()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)
    const horarioId = (
      await admin
        .from('horarios_planificados')
        .insert({
          equipo_id: equipoId,
          cancha_id: canchaId,
          dia_semana: 1,
          hora_inicio: '10:00',
          duracion_minutos: 90,
          vigente_desde: '2020-01-01',
        })
        .select('id')
        .single()
    ).data!.id as string

    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horarioId,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, inicioSemana, '10:00'),
        duracion_minutos: 90,
        estado: 'cancelado',
        // Motivo poco frecuente a propósito (ver paginaCuadranteEntrenador.test.ts):
        // evita falso positivo por datos de otro test en la misma semana.
        motivo_cancelacion: 'material_insuficiente',
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'cancelada' })

    const { dias } = await obtenerSemanaEntrenamientos([equipoId], inicioSemana, usuarioPruebaId)

    expect(contieneTexto(dias, 'Material insuficiente')).toBe(true)
  })

  // Regresión de la issue #700: la sesión materializada se emparejaba con su
  // ocurrencia por `${horario}_${fecha_hora.slice(0, 10)}` — el día en UTC.
  // A las 00:30 en Madrid ese día es el anterior, así que la cancelación de
  // un recurrente de madrugada no se reflejaba.
  it('issue #700: una sesión materializada y cancelada a las 00:30 (Europe/Madrid) se refleja como cancelada en su día', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    const inicioSemana = inicioDeEstaSemana()
    const miercoles = sumarDias(inicioSemana, 2)
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)
    const horarioId = (
      await admin
        .from('horarios_planificados')
        .insert({
          equipo_id: equipoId,
          cancha_id: canchaId,
          dia_semana: 3,
          hora_inicio: '00:30',
          duracion_minutos: 90,
          vigente_desde: '2020-01-01',
        })
        .select('id')
        .single()
    ).data!.id as string

    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horarioId,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, miercoles, '00:30'),
        duracion_minutos: 90,
        estado: 'cancelado',
        motivo_cancelacion: 'material_insuficiente',
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'cancelada' })

    const { dias } = await obtenerSemanaEntrenamientos([equipoId], inicioSemana, usuarioPruebaId)
    const entradas = eventosDeLaSemana(dias).filter((e) => e.equipoNombre === nombreEquipo)

    expect(entradas).toHaveLength(1)
    expect(entradas[0]).toMatchObject({ fecha: miercoles, horaInicio: '00:30', cancelada: true, motivoCancelacion: 'Material insuficiente' })
  })

  it('sin equipos, no consulta nada y devuelve la semana vacía', async () => {
    const { dias, error } = await obtenerSemanaEntrenamientos([], inicioDeEstaSemana(), usuarioPruebaId)

    expect(dias).toEqual([])
    expect(error).toBeNull()
  })

  // Regresión de la issue #454: cuadrante_entrenamientos_puntuales() no
  // devolvía equipo_id, así que `puntuales.filter(p => equipoIds.includes(p.equipo_id))`
  // comparaba siempre contra undefined y descartaba todos los puntuales.
  it('un entrenamiento puntual del equipo aparece en la semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    const inicioSemana = inicioDeEstaSemana()
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, inicioSemana, '18:00'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const { dias, error } = await obtenerSemanaEntrenamientos([equipoId], inicioSemana, usuarioPruebaId)

    expect(error).toBeNull()
    expect(contieneTexto(dias, nombreEquipo)).toBe(true)
  })

  // Regresión de la issue #454: el filtro de fecha de
  // cuadrante_entrenamientos_puntuales() casteaba p_desde/p_hasta (date)
  // directamente a timestamptz, interpretado por Postgres en UTC — un
  // puntual a primera hora del lunes en Europe/Madrid cae, en UTC, todavía
  // en la noche del domingo, y quedaba fuera del rango de la semana.
  it('un entrenamiento puntual a primera hora del lunes (Europe/Madrid) aparece igualmente', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    const inicioSemana = inicioDeEstaSemana()
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, inicioSemana, '00:30'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const { dias, error } = await obtenerSemanaEntrenamientos([equipoId], inicioSemana, usuarioPruebaId)

    expect(error).toBeNull()
    expect(contieneTexto(dias, nombreEquipo)).toBe(true)
  })
})

// Feature #694: los partidos entran en el calendario de Deportista/Familia.
async function crearPartidoDePrueba(opciones: {
  equipoId: string
  canchaId?: string | null
  fechaHoraISO: string
  rival: string
  esLocal?: boolean
  lugar?: string | null
  estado?: string
  fechaPorConfirmar?: boolean
}): Promise<string> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: opciones.equipoId, cancha_id: opciones.canchaId ?? null, fecha_hora: opciones.fechaHoraISO })
    .select('id')
    .single()
  const { data: partido } = await admin
    .from('partidos')
    .insert({
      evento_id: evento!.id,
      es_local: opciones.esLocal ?? true,
      lugar: opciones.lugar ?? null,
      rival: opciones.rival,
      estado: opciones.estado ?? 'confirmado',
      fecha_por_confirmar: opciones.fechaPorConfirmar ?? false,
    })
    .select('id')
    .single()
  return partido!.id as string
}

async function crearEquipoDePrueba(): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  await admin.from('equipos').insert({ id, nombre })
  limpieza.equipo(id)
  return { id, nombre }
}

function eventosDeLaSemana(dias: Awaited<ReturnType<typeof obtenerSemanaEntrenamientos>>['dias']) {
  return dias.flatMap((d) => d.eventos.map((e) => ({ ...e, fecha: d.fecha })))
}

describe('obtenerSemanaEntrenamientos — partidos (feature #694)', () => {
  it('un partido local del equipo aparece el día y la hora correctos, como "Equipo vs Rival" y con su lugar', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipo = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const sabado = sumarDias(inicioSemana, 5)
    const rival = `Rival ${randomUUID()}`
    await crearPartidoDePrueba({ equipoId: equipo.id, canchaId, fechaHoraISO: construirFechaHora(zona, sabado, '18:00'), rival })

    const { dias } = await obtenerSemanaEntrenamientos([equipo.id], inicioSemana, usuarioPruebaId)
    const partido = eventosDeLaSemana(dias).find((e) => e.equipoNombre === `${equipo.nombre} vs ${rival}`)

    expect(partido).toBeDefined()
    expect(partido!.fecha).toBe(sabado)
    expect(partido!.horaInicio).toBe('18:00')
    expect(partido!.horaRango).toBe('18:00–20:00')
    expect(partido!.pabellonNombre).toMatch(/^Local · Pabellón de prueba .* · Cancha de prueba /)
    expect(partido!.cancelada).toBe(false)
  })

  it('un partido de visitante muestra el lugar del rival', async () => {
    const equipo = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const rival = `Rival ${randomUUID()}`
    await crearPartidoDePrueba({
      equipoId: equipo.id,
      fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 6), '12:00'),
      rival,
      esLocal: false,
      lugar: 'Pabellón del rival',
    })

    const { dias } = await obtenerSemanaEntrenamientos([equipo.id], inicioSemana, usuarioPruebaId)
    const partido = eventosDeLaSemana(dias).find((e) => e.equipoNombre.endsWith(rival))

    expect(partido!.pabellonNombre).toBe('Pabellón del rival')
  })

  it('un partido cancelado aparece como cancelado', async () => {
    const equipo = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const rival = `Rival ${randomUUID()}`
    await crearPartidoDePrueba({ equipoId: equipo.id, fechaHoraISO: construirFechaHora(zona, inicioSemana, '19:00'), rival, estado: 'cancelado' })

    const { dias } = await obtenerSemanaEntrenamientos([equipo.id], inicioSemana, usuarioPruebaId)

    expect(eventosDeLaSemana(dias).find((e) => e.equipoNombre.endsWith(rival))!.cancelada).toBe(true)
  })

  it('un partido de un equipo ajeno no aparece', async () => {
    const propio = await crearEquipoDePrueba()
    const ajeno = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const rival = `Rival ${randomUUID()}`
    await crearPartidoDePrueba({ equipoId: ajeno.id, fechaHoraISO: construirFechaHora(zona, inicioSemana, '19:00'), rival })

    const { dias } = await obtenerSemanaEntrenamientos([propio.id], inicioSemana, usuarioPruebaId)

    expect(contieneTexto(dias, rival)).toBe(false)
  })

  it('un partido con fecha por confirmar no aparece', async () => {
    const equipo = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const rival = `Rival ${randomUUID()}`
    await crearPartidoDePrueba({
      equipoId: equipo.id,
      fechaHoraISO: construirFechaHora(zona, sumarDias(inicioSemana, 6), '00:00'),
      rival,
      fechaPorConfirmar: true,
    })

    const { dias } = await obtenerSemanaEntrenamientos([equipo.id], inicioSemana, usuarioPruebaId)

    expect(contieneTexto(dias, rival)).toBe(false)
  })

  it('un partido de otro equipo aparece si la persona está en su convocatoria (feature #630)', async () => {
    const propio = await crearEquipoDePrueba()
    const otro = await crearEquipoDePrueba()
    const inicioSemana = inicioDeEstaSemana()
    const rival = `Rival ${randomUUID()}`
    const partidoId = await crearPartidoDePrueba({ equipoId: otro.id, fechaHoraISO: construirFechaHora(zona, inicioSemana, '20:00'), rival })
    const { data: persona } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Convocada de prueba ${randomUUID()}` })
      .select('id')
      .single()
    limpieza.persona(persona!.id)
    await admin.from('convocatorias_partido').insert({ partido_id: partidoId, deportista_id: persona!.id })

    const sinConvocatoria = await obtenerSemanaEntrenamientos([propio.id], inicioSemana, usuarioPruebaId)
    const conConvocatoria = await obtenerSemanaEntrenamientos([propio.id], inicioSemana, usuarioPruebaId, [persona!.id])

    expect(contieneTexto(sinConvocatoria.dias, rival)).toBe(false)
    expect(contieneTexto(conConvocatoria.dias, rival)).toBe(true)
  })
})
