import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerPartidosAdmin, obtenerPartidosEntrenador } from '@/lib/partidos/obtenerPartidosAdmin'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Semana lejana (lunes 6 – domingo 12 de octubre de 2031) para no mezclarse
// con partidos de otros tests ni de la semilla.
const SEMANA = { desde: '2031-10-06', hasta: '2031-10-12' }

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

async function crearEquipoDePrueba(temporadaId?: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  await admin.from('equipos').insert({ id, nombre, ...(temporadaId ? { temporada_id: temporadaId } : {}) })
  limpieza.equipo(id)
  return { id, nombre }
}

async function crearPartido(
  equipoId: string,
  fechaHora: string,
  datos: Record<string, unknown> = {}
): Promise<string> {
  const { data: evento } = await admin.from('eventos').insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: fechaHora }).select('id').single()
  const { data: partido } = await admin
    .from('partidos')
    .insert({ evento_id: evento!.id, es_local: false, rival: 'Rival de prueba', lugar: 'Pabellón rival', ...datos })
    .select('id')
    .single()
  return partido!.id as string
}

describe('obtenerPartidosAdmin (feature #632)', () => {
  it('sin usuarioId, no consulta nada', async () => {
    expect(await obtenerPartidosAdmin(undefined, SEMANA)).toEqual({ partidos: [], equipos: [], entrenadores: [], temporada: null, error: null })
  })

  it('un entrenador no puede consultarla', async () => {
    const { partidos, error } = await obtenerPartidosAdmin(await idPerfilPorEmail('principal@test.local'), SEMANA)
    expect(partidos).toEqual([])
    expect(error).toBeTruthy()
  })

  it('el director técnico sí puede consultarla', async () => {
    const { error } = await obtenerPartidosAdmin(await idPerfilPorEmail('director-tecnico@test.local'), SEMANA)
    expect(error).toBeNull()
  })

  it('incluye los partidos de lunes 00:00 a domingo 23:59 en hora de Madrid, ordenados por fecha, y nada fuera', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId } = await crearEquipoDePrueba()
    const domingoNoche = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-12', '23:30'))
    const lunesMadrugada = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-06', '00:15'))
    const domingoAnterior = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-05', '23:45'))
    const lunesSiguiente = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-13', '00:15'))

    const { partidos, error } = await obtenerPartidosAdmin(idAdmin, SEMANA)

    expect(error).toBeNull()
    const ids = partidos.filter((p) => p.equipoId === equipoId).map((p) => p.id)
    expect(ids).toEqual([lunesMadrugada, domingoNoche])
    expect(ids).not.toContain(domingoAnterior)
    expect(ids).not.toContain(lunesSiguiente)
  })

  it('el grupo de competición sale de la competición enlazada; sin ella, del texto libre', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId } = await crearEquipoDePrueba()
    const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', 'fmvb').single()
    const { data: competicion } = await admin
      .from('competiciones')
      .insert({
        equipo_id: equipoId,
        proveedor_id: proveedor!.id,
        external_id: randomUUID(),
        temporada_externa: '2031-2032',
        categoria: 'infantil',
        genero: 'femenino',
        division: '1ª DIVISIÓN AUT. ZONAL',
        grupo: 'A',
        tipo_competicion: 'Federadas',
      })
      .select('id')
      .single()
    limpieza.competicion(competicion!.id as string)

    const sincronizado = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-08', '18:00'), {
      origen: 'sincronizado',
      competicion_id: competicion!.id,
      external_id: randomUUID(),
      jornada: '3',
    })
    const manual = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-09', '18:00'), { competicion: 'Amistoso de pretemporada' })
    const sinNada = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-10', '18:00'))

    const { partidos } = await obtenerPartidosAdmin(idAdmin, SEMANA)
    const porId = new Map(partidos.map((p) => [p.id, p]))

    expect(porId.get(sincronizado)).toMatchObject({
      competicionEtiqueta: 'Federadas · infantil · femenino · 1ª DIVISIÓN AUT. ZONAL · A',
      resultadoSincronizable: true,
      jornada: '3',
      equipoId,
    })
    expect(porId.get(manual)).toMatchObject({ competicionEtiqueta: 'Amistoso de pretemporada', resultadoSincronizable: false })
    expect(porId.get(sinNada)?.competicionEtiqueta).toBeNull()
  })

  it('feature #870: jornadaTerminada cuando el resto de encuentros de la jornada (sin DESCANSA) están finalizados', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId } = await crearEquipoDePrueba()
    const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', 'fmvb').single()
    const { data: competicion } = await admin
      .from('competiciones')
      .insert({ equipo_id: equipoId, proveedor_id: proveedor!.id, external_id: randomUUID(), temporada_externa: '2031-2032', categoria: 'infantil', genero: 'femenino' })
      .select('id')
      .single()
    limpieza.competicion(competicion!.id as string)
    const competicionId = competicion!.id as string

    const descanso = (jornada: string, fecha: string) =>
      crearPartido(equipoId, construirFechaHora(zona, fecha, '18:00'), {
        origen: 'sincronizado',
        competicion_id: competicionId,
        external_id: randomUUID(),
        jornada,
        rival: 'DESCANSA',
      })
    const enCompeticion = (jornada: string, local: string, visitante: string, estado: string) =>
      admin.from('partidos_competicion').insert({
        competicion_id: competicionId,
        external_id: randomUUID(),
        jornada,
        fecha_hora: construirFechaHora(zona, '2031-10-08', '18:00'),
        local_nombre: local,
        visitante_nombre: visitante,
        estado,
      })

    const terminada = await descanso('1', '2031-10-08')
    const enCurso = await descanso('2', '2031-10-09')
    const sinDatos = await descanso('3', '2031-10-10')
    await enCompeticion('1', 'A', 'DESCANSA 4', 'confirmado')
    await enCompeticion('1', 'B', 'C', 'finalizado')
    await enCompeticion('2', 'A', 'DESCANSA', 'confirmado')
    await enCompeticion('2', 'B', 'C', 'confirmado')

    const { partidos } = await obtenerPartidosAdmin(idAdmin, SEMANA)
    const porId = new Map(partidos.map((p) => [p.id, p]))
    expect(porId.get(terminada)?.jornadaTerminada).toBe(true)
    expect(porId.get(enCurso)?.jornadaTerminada).toBe(false)
    expect(porId.get(sinDatos)?.jornadaTerminada).toBe(false)
  })

  it('temporada: los partidos de los equipos de la temporada activa, de cualquier fecha, y no los de otra temporada', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { data: temporadaActiva } = await admin.from('temporadas').select('id, nombre').eq('activa', true).single()
    const { id: equipoActivo, nombre: nombreActivo } = await crearEquipoDePrueba()

    const idTemporadaInactiva = randomUUID()
    await admin.from('temporadas').insert({
      id: idTemporadaInactiva,
      nombre: `Temporada de prueba ${idTemporadaInactiva}`,
      fecha_inicio: '2000-09-01',
      fecha_fin: '2001-06-30',
      activa: false,
    })
    limpieza.temporada(idTemporadaInactiva)
    const { id: equipoInactivo } = await crearEquipoDePrueba(idTemporadaInactiva)

    const partidoActivo = await crearPartido(equipoActivo, construirFechaHora(zona, '2033-03-01', '10:00'))
    const partidoInactivo = await crearPartido(equipoInactivo, construirFechaHora(zona, '2033-03-01', '10:00'))

    const { partidos, equipos, temporada, error } = await obtenerPartidosAdmin(idAdmin, 'temporada')

    expect(error).toBeNull()
    expect(temporada).toEqual({ id: temporadaActiva!.id, nombre: temporadaActiva!.nombre })
    const ids = partidos.map((p) => p.id)
    expect(ids).toContain(partidoActivo)
    expect(ids).not.toContain(partidoInactivo)
    expect(equipos).toContainEqual({ id: equipoActivo, nombre: nombreActivo, tipoLiga: null })
    expect(equipos.some((e) => e.id === equipoInactivo)).toBe(false)
  })

  it('las opciones de equipo incluyen los equipos de la temporada activa aunque no jueguen en el intervalo', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id, nombre } = await crearEquipoDePrueba()

    const { equipos } = await obtenerPartidosAdmin(idAdmin, SEMANA)

    expect(equipos).toContainEqual({ id, nombre, tipoLiga: null })
  })

  it('entrenador responsable (feature #636): el reasignado si lo hay, si no el asignado; null sin ninguno; y opciones del filtro', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const { data: nombres } = await admin.rpc('nombres_usuarios', { p_ids: [idPrincipal, idSecundario] })
    const nombre = new Map((nombres as { id: string; nombre: string }[]).map((n) => [n.id, n.nombre]))
    const { id: equipoId } = await crearEquipoDePrueba()

    const asignado = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-07', '18:00'), { entrenador_id: idPrincipal })
    const reasignado = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-08', '18:00'), {
      entrenador_id: idPrincipal,
      entrenador_real_id: idSecundario,
    })
    const sinEntrenador = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-09', '18:00'))

    const { partidos, entrenadores } = await obtenerPartidosAdmin(idAdmin, SEMANA)
    const porId = new Map(partidos.map((p) => [p.id, p]))

    expect(porId.get(asignado)).toMatchObject({ entrenadorId: idPrincipal, entrenadorNombre: nombre.get(idPrincipal) })
    expect(porId.get(reasignado)).toMatchObject({ entrenadorId: idSecundario, entrenadorNombre: nombre.get(idSecundario) })
    expect(porId.get(sinEntrenador)).toMatchObject({ entrenadorId: null, entrenadorNombre: null })
    expect(entrenadores).toContainEqual({ id: idPrincipal, nombre: nombre.get(idPrincipal) })
    expect(entrenadores).toContainEqual({ id: idSecundario, nombre: nombre.get(idSecundario) })
    expect(entrenadores.map((e) => e.nombre)).toEqual([...entrenadores.map((e) => e.nombre)].sort((a, b) => a.localeCompare(b, 'es')))
  })

  it('feature #755: con los datos de «Gestionar partido» — el entrenador asignado (no el reasignado), la cancha y la competición libre', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const { id: equipoId } = await crearEquipoDePrueba()
    const partidoId = await crearPartido(equipoId, construirFechaHora(zona, '2031-10-10', '18:00'), {
      entrenador_id: idPrincipal,
      entrenador_real_id: idSecundario,
      competicion: 'Copa de prueba',
    })

    const { partidos } = await obtenerPartidosAdmin(idAdmin, SEMANA)
    expect(partidos.find((p) => p.id === partidoId)!.edicion).toEqual({
      entrenadorAsignadoId: idPrincipal,
      ocupacion: null,
      competicionLibre: 'Copa de prueba',
      // Feature #799: sin competición enlazada, sin número de sets.
      setsPorPartido: null,
    })

    // Ni el entrenador los recibe (no puede gestionar partidos desde el módulo).
    const { partidos: delEntrenador } = await obtenerPartidosEntrenador(idSecundario, SEMANA)
    expect(delEntrenador.find((p) => p.id === partidoId)).toBeDefined()
    expect(delEntrenador.find((p) => p.id === partidoId)!.edicion).toBeUndefined()
  })
})

describe('obtenerPartidosEntrenador (feature #704)', () => {
  it('sin usuarioId, no consulta nada', async () => {
    expect(await obtenerPartidosEntrenador(undefined, SEMANA)).toEqual({ partidos: [], equipos: [], entrenadores: [], temporada: null, error: null })
  })

  it('solo los partidos en los que puede entrar: de sus equipos y los que lleva por reasignación', async () => {
    const idEntrenador = await idPerfilPorEmail('ajeno@test.local')
    const idOtro = await idPerfilPorEmail('principal@test.local')

    const id = randomUUID()
    const nombreSuyo = `Equipo de prueba ${id}`
    await admin.from('equipos').insert({ id, nombre: nombreSuyo, entrenador_secundario_id: idEntrenador })
    limpieza.equipo(id)
    const { id: equipoAjeno } = await crearEquipoDePrueba()

    const deSuEquipo = await crearPartido(id, construirFechaHora(zona, '2031-10-07', '18:00'), { entrenador_id: idOtro })
    const reasignadoAEl = await crearPartido(equipoAjeno, construirFechaHora(zona, '2031-10-08', '18:00'), { entrenador_id: idOtro, entrenador_real_id: idEntrenador })
    const ajeno = await crearPartido(equipoAjeno, construirFechaHora(zona, '2031-10-09', '18:00'), { entrenador_id: idOtro })

    const { partidos, equipos, entrenadores, error } = await obtenerPartidosEntrenador(idEntrenador, SEMANA)

    expect(error).toBeNull()
    const ids = partidos.map((p) => p.id)
    expect(ids).toContain(deSuEquipo)
    expect(ids).toContain(reasignadoAEl)
    expect(ids).not.toContain(ajeno)
    expect(equipos).toContainEqual({ id, nombre: nombreSuyo, tipoLiga: null })
    expect(entrenadores).toEqual([])
  })
})

// Feature #1089: un partido entre dos equipos del club llega con una fila por equipo y la misma clave.
describe('obtenerPartidosAdmin: derbi entre dos equipos del club (feature #1089)', () => {
  async function crearCompeticion(equipoId: string): Promise<string> {
    const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', 'fmvb').single()
    const { data: competicion } = await admin
      .from('competiciones')
      .insert({ equipo_id: equipoId, proveedor_id: proveedor!.id, external_id: randomUUID(), temporada_externa: '2031-2032', categoria: 'infantil', genero: 'femenino' })
      .select('id')
      .single()
    return limpieza.competicion(competicion!.id as string)
  }

  it('las dos filas del derbi llevan la misma clave, también en el ámbito de un entrenador de uno solo de los equipos; un partido contra un externo, ninguna', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const idEntrenador = await idPerfilPorEmail('ajeno@test.local')
    const equipoA = randomUUID()
    await admin.from('equipos').insert({ id: equipoA, nombre: `Equipo A ${equipoA}`, entrenador_secundario_id: idEntrenador })
    limpieza.equipo(equipoA)
    const { id: equipoB } = await crearEquipoDePrueba()
    const competicionA = await crearCompeticion(equipoA)
    const competicionB = await crearCompeticion(equipoB)
    const idDerbi = randomUUID()
    const fecha = construirFechaHora(zona, '2031-10-08', '18:00')
    const sincronizado = (competicion: string, externalId: string, rival: string) => ({ origen: 'sincronizado', competicion_id: competicion, external_id: externalId, rival })
    const deA = await crearPartido(equipoA, fecha, sincronizado(competicionA, idDerbi, 'Equipo B'))
    const deB = await crearPartido(equipoB, fecha, sincronizado(competicionB, idDerbi, 'Equipo A'))
    const externo = await crearPartido(equipoA, fecha, sincronizado(competicionA, randomUUID(), 'Rival externo'))

    const { partidos } = await obtenerPartidosAdmin(idAdmin, SEMANA)
    const claveAdmin = new Map(partidos.map((p) => [p.id, p.derbiClave]))
    expect(claveAdmin.get(deA)).toBeTruthy()
    expect(claveAdmin.get(deB)).toBe(claveAdmin.get(deA))
    expect(claveAdmin.get(externo)).toBeNull()

    const delEntrenador = await obtenerPartidosEntrenador(idEntrenador, SEMANA)
    const claveEntrenador = new Map(delEntrenador.partidos.map((p) => [p.id, p.derbiClave]))
    expect(claveEntrenador.has(deB)).toBe(false)
    expect(claveEntrenador.get(deA)).toBe(claveAdmin.get(deA))
  })
})
