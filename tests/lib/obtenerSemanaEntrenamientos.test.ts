import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerSemanaEntrenamientos, lunesDeLaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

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
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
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
        fecha_hora: construirFechaHora(inicioSemana, '10:00'),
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
        fecha_hora: construirFechaHora(inicioSemana, '18:00'),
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
        fecha_hora: construirFechaHora(inicioSemana, '00:30'),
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
