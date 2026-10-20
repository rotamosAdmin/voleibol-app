import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerAgendaHoy } from '@/lib/resumen/obtenerAgendaHoy'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  await admin.from('equipos').insert({ id, nombre })
  limpieza.equipo(id)
  return { id, nombre }
}

describe('obtenerAgendaHoy', () => {
  it('sin usuarioId, no consulta nada y devuelve la agenda vacía', async () => {
    const { entradas, error } = await obtenerAgendaHoy(undefined)
    expect(entradas).toEqual([])
    expect(error).toBeNull()
  })

  it('un entrenador (no admin) no puede consultarla', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { entradas, error } = await obtenerAgendaHoy(idPrincipal)
    expect(entradas).toEqual([])
    expect(error).toBeTruthy()
  })

  it('un horario recurrente de hoy aparece con su hora, equipo y lugar', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { diaSemana } = fechaHoyEnZonaClub(zona)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemana,
      hora_inicio: '06:15',
      duracion_minutos: 60,
      vigente_desde: '2020-01-01',
    })

    const { entradas, error } = await obtenerAgendaHoy(idAdmin)

    expect(error).toBeNull()
    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ horaInicio: '06:15', horaFin: '07:15', tipo: 'entrenamiento', detalle: 'Entrenamiento' })
  })

  it('una sesión materializada y cancelada aparece como tipo "cancelado"', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy, diaSemana } = fechaHoyEnZonaClub(zona)
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemana,
        hora_inicio: '06:30',
        duracion_minutos: 60,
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
        fecha_hora: construirFechaHora(zona, hoy, '06:30'),
        duracion_minutos: 60,
        estado: 'cancelado',
        motivo_cancelacion: 'otros',
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'cancelada' })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ tipo: 'cancelado', detalle: 'Entrenamiento cancelado' })
  })

  it('un entrenamiento puntual de hoy aparece como tipo "entrenamiento"', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, hoy, '06:45'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ horaInicio: '06:45', tipo: 'entrenamiento', detalle: 'Entrenamiento' })
  })

  it('un partido de hoy aparece con el rival en el detalle', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const rival = `Rival de prueba ${randomUUID()}`
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, hoy, '07:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: evento!.id, es_local: true, rival })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ tipo: 'partido', detalle: `Partido vs ${rival}` })
    expect(entrada?.lugar).toMatch(/^Local · /)
  })

  it('un partido de hoy sin cancha muestra "Local · <lugar>" de local y el lugar de visitante (feature #634)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoLocal, nombre: nombreLocal } = await crearEquipoDePrueba()
    const { id: equipoVisitante, nombre: nombreVisitante } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    for (const [equipoId, esLocal, lugar] of [
      [equipoLocal, true, 'PABELLON KIKE BLANCO, C/ RIO 2'],
      [equipoVisitante, false, 'Pabellón rival'],
    ] as const) {
      const { data: evento } = await admin
        .from('eventos')
        .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, hoy, '07:05') })
        .select('id')
        .single()
      await admin.from('partidos').insert({ evento_id: evento!.id, es_local: esLocal, lugar, rival: 'Rival' })
    }

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    expect(entradas.find((e) => e.equipoNombre === nombreLocal)?.lugar).toBe('Local · PABELLON KIKE BLANCO, C/ RIO 2')
    expect(entradas.find((e) => e.equipoNombre === nombreVisitante)?.lugar).toBe('Pabellón rival')
  })

  it('el pabellón de un partido solo cuenta de local: lugarLocal sin cancha, pabellonId con ella, nada de visitante (bugfix #730)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: localSinCancha, nombre: nombreLocalSinCancha } = await crearEquipoDePrueba()
    const { id: localConCancha, nombre: nombreLocalConCancha } = await crearEquipoDePrueba()
    const { id: visitante, nombre: nombreVisitante } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    for (const [equipoId, esLocal, cancha, lugar] of [
      [localSinCancha, true, null, '  PABELLON KIKE BLANCO  '],
      [localConCancha, true, canchaId, 'Texto del proveedor'],
      [visitante, false, canchaId, 'Pabellón rival'],
    ] as const) {
      const { data: evento } = await admin
        .from('eventos')
        .insert({ tipo: 'partido', equipo_id: equipoId, cancha_id: cancha, fecha_hora: construirFechaHora(zona, hoy, '07:10') })
        .select('id')
        .single()
      await admin.from('partidos').insert({ evento_id: evento!.id, es_local: esLocal, lugar, rival: 'Rival' })
    }

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    expect(entradas.find((e) => e.equipoNombre === nombreLocalSinCancha)).toMatchObject({ pabellonId: null, lugarLocal: 'PABELLON KIKE BLANCO' })
    expect(entradas.find((e) => e.equipoNombre === nombreLocalConCancha)?.pabellonId).toBeTruthy()
    expect(entradas.find((e) => e.equipoNombre === nombreLocalConCancha)?.lugarLocal).toBeNull()
    expect(entradas.find((e) => e.equipoNombre === nombreVisitante)).toMatchObject({ pabellonId: null, lugarLocal: null })
  })

  it('un partido con fecha por confirmar no aparece aunque su fecha de referencia sea hoy (feature #689)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, hoy, '00:00') })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: evento!.id, es_local: true, rival: 'Rival', fecha_por_confirmar: true })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    expect(entradas.find((e) => e.equipoNombre === nombreEquipo)).toBeUndefined()
  })

  it('un partido de hoy lleva los datos de su detalle, con el resultado si está finalizado (issue #615)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, hoy, '07:05'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    const { data: partido } = await admin
      .from('partidos')
      .insert({
        evento_id: evento!.id,
        es_local: true,
        rival: 'Rival finalizado',
        estado: 'finalizado',
        sets_favor: 3,
        sets_contra: 1,
        set1_favor: 25,
        set1_contra: 20,
      })
      .select('id')
      .single()

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada?.tipo).toBe('partido')
    expect(entrada?.partido).toMatchObject({
      id: partido!.id,
      equipoId,
      equipoNombre: nombreEquipo,
      rival: 'Rival finalizado',
      estado: 'finalizado',
      setsFavor: 3,
      setsContra: 1,
      detalleSets: [{ favor: 25, contra: 20 }],
    })
  })

  it('marca como sincronizable solo un partido sincronizado de proveedor activo no manual (issue #620)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)

    async function crearPartidoDeHoy(origen: 'manual' | 'sincronizado', proveedorCode: string | null): Promise<string> {
      const { id: equipoId, nombre } = await crearEquipoDePrueba()
      let competicionId: string | null = null
      if (proveedorCode) {
        const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', proveedorCode).single()
        const { data: competicion } = await admin
          .from('competiciones')
          .insert({ equipo_id: equipoId, proveedor_id: proveedor!.id, external_id: randomUUID(), temporada_externa: '2025-2026' })
          .select('id')
          .single()
        competicionId = limpieza.competicion(competicion!.id as string)
      }
      const { data: evento } = await admin
        .from('eventos')
        .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, hoy, '07:10') })
        .select('id')
        .single()
      await admin
        .from('partidos')
        .insert({ evento_id: evento!.id, es_local: true, rival: 'Rival', origen, competicion_id: competicionId, external_id: randomUUID() })
      return nombre
    }

    const sincronizado = await crearPartidoDeHoy('sincronizado', 'fmvb')
    const deCompeticionManual = await crearPartidoDeHoy('sincronizado', 'manual')
    const altaManual = await crearPartidoDeHoy('manual', null)

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    expect(entradas.find((e) => e.equipoNombre === sincronizado)?.resultadoSincronizable).toBe(true)
    expect(entradas.find((e) => e.equipoNombre === deCompeticionManual)?.resultadoSincronizable).toBe(false)
    expect(entradas.find((e) => e.equipoNombre === altaManual)?.resultadoSincronizable).toBe(false)
  })

  it('las entradas que no son partido no llevan datos de detalle de partido', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { diaSemana } = fechaHoyEnZonaClub(zona)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemana,
      hora_inicio: '06:20',
      duracion_minutos: 60,
      vigente_desde: '2020-01-01',
    })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada?.tipo).toBe('entrenamiento')
    expect(entrada?.partido).toBeUndefined()
  })

  it('un partido de hoy cancelado aparece como tipo "cancelado"', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, hoy, '07:15'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: evento!.id, es_local: true, rival: 'Rival cancelado', estado: 'cancelado' })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ tipo: 'cancelado', detalle: 'Partido cancelado' })
  })

  it('las entradas están ordenadas cronológicamente', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoTarde, nombre: nombreTarde } = await crearEquipoDePrueba()
    const { id: equipoTemprano, nombre: nombreTemprano } = await crearEquipoDePrueba()
    const { diaSemana } = fechaHoyEnZonaClub(zona)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoTarde,
      cancha_id: canchaId,
      dia_semana: diaSemana,
      hora_inicio: '08:00',
      duracion_minutos: 60,
      vigente_desde: '2020-01-01',
    })
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoTemprano,
      cancha_id: canchaId,
      dia_semana: diaSemana,
      hora_inicio: '05:00',
      duracion_minutos: 60,
      vigente_desde: '2020-01-01',
    })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const posTemprano = entradas.findIndex((e) => e.equipoNombre === nombreTemprano)
    const posTarde = entradas.findIndex((e) => e.equipoNombre === nombreTarde)
    expect(posTemprano).toBeGreaterThanOrEqual(0)
    expect(posTarde).toBeGreaterThanOrEqual(0)
    expect(posTemprano).toBeLessThan(posTarde)
  })

  it('una entrada recurrente incluye el pabellonId de su cancha (issue #385, KPI "Pabellones utilizados hoy")', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
    limpieza.pabellon(pabellonId)
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { diaSemana } = fechaHoyEnZonaClub(zona)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemana,
      hora_inicio: '09:00',
      duracion_minutos: 60,
      vigente_desde: '2020-01-01',
    })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ pabellonId })
  })

  it('una entrada sin cancha asignada tiene pabellonId null', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        fecha_hora: construirFechaHora(zona, hoy, '09:15'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const { entradas } = await obtenerAgendaHoy(idAdmin)

    const entrada = entradas.find((e) => e.equipoNombre === nombreEquipo)
    expect(entrada).toMatchObject({ pabellonId: null })
  })
})
