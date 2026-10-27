import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerClasificaciones, obtenerFilasClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerResultados } from '@/lib/competiciones/obtenerResultados'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(nombre = `Equipo de prueba ${randomUUID()}`): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

// Sembrado por la migración de la #357 — mismo helper que tests/lib/CompetitionService.test.ts.
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(
  equipoId: string,
  opciones: { nombre?: string; tipoCompeticion?: string; fechaFin?: string } = {}
): Promise<string> {
  const proveedorId = await obtenerProveedorManualId()
  const { data, error } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: proveedorId,
      external_id: `manual-${randomUUID()}`,
      nombre: opciones.nombre ?? null,
      tipo_competicion: opciones.tipoCompeticion ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

async function insertarFilaClasificacion(
  competicionId: string,
  fila: { equipoNombre: string; equipoId?: string | null; posicion: number; puntos: number; clubIdExterno?: string | null }
): Promise<void> {
  const { error } = await admin.from('clasificaciones').insert({
    competicion_id: competicionId,
    equipo_nombre: fila.equipoNombre,
    equipo_id: fila.equipoId ?? null,
    posicion: fila.posicion,
    puntos: fila.puntos,
    partidos_jugados: fila.posicion + 3,
    partidos_ganados: fila.posicion + 1,
    partidos_perdidos: 1,
    club_id_externo: fila.clubIdExterno ?? null,
  })
  if (error) throw new Error(`No se pudo insertar la fila de clasificación de prueba: ${error.message}`)
}

describe('obtenerClasificaciones', () => {
  it('sin equipoIds, devuelve la lista vacía sin consultar', async () => {
    expect(await obtenerClasificaciones([], usuarioPruebaId)).toEqual([])
  })

  it('un equipo sin competición enlazada no genera ninguna entrada', async () => {
    const equipoId = await crearEquipoDePrueba()
    expect(await obtenerClasificaciones([equipoId], usuarioPruebaId)).toEqual([])
  })

  it('una competición sin clasificación sincronizada todavía no genera entrada', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearCompeticionDePrueba(equipoId)
    expect(await obtenerClasificaciones([equipoId], usuarioPruebaId)).toEqual([])
  })

  it('feature #799: marca nuestra fila y la del rival de cada partido con resultado manual', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Nosotros', equipoId, posicion: 1, puntos: 10 })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'CV Leganés', posicion: 2, puntos: 8 })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Otro', posicion: 3, puntos: 5 })
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: '2026-10-11T18:00:00+02:00', estado: 'pendiente' })
      .select('id')
      .single()
    await admin.from('partidos').insert({
      evento_id: evento!.id,
      rival: 'cv leganes',
      es_local: true,
      competicion_id: competicionId,
      origen: 'sincronizado',
      external_id: `m-${randomUUID()}`,
      estado: 'finalizado',
      resultado_manual: true,
    })

    const marcadas = (filas: { equipoNombre: string; faltaResultadoManual?: boolean }[]) =>
      filas.filter((f) => f.faltaResultadoManual).map((f) => f.equipoNombre)
    const [clasificacion] = await obtenerClasificaciones([equipoId], usuarioPruebaId)
    expect(marcadas(clasificacion.filas)).toEqual(['Nosotros', 'CV Leganés'])
    const filas = await conTransaccion((client) => obtenerFilasClasificacion(client, competicionId), usuarioPruebaId)
    expect(marcadas(filas)).toEqual(['Nosotros', 'CV Leganés'])
  })

  // Bugfix #1030: un equipo con una competición terminada (dada de alta
  // antes) y otra en curso mostraba la terminada — las vistas de un equipo
  // pintan la primera y las competiciones salían sin orden. Ahora van las
  // vigentes primero y, detrás, las terminadas (la que acabó más tarde antes).
  it('ordena las competiciones del equipo: la vigente primero y las terminadas después', async () => {
    const equipoId = await crearEquipoDePrueba()
    const terminadaAntes = await crearCompeticionDePrueba(equipoId, { nombre: 'Fase 1', fechaFin: '2020-01-31' })
    const terminadaDespues = await crearCompeticionDePrueba(equipoId, { nombre: 'Fase 2', fechaFin: '2020-03-31' })
    const vigente = await crearCompeticionDePrueba(equipoId, { nombre: 'Fase final' })
    for (const competicionId of [terminadaAntes, terminadaDespues, vigente]) {
      await insertarFilaClasificacion(competicionId, { equipoNombre: 'Nosotros', equipoId, posicion: 1, puntos: 10 })
    }

    const resultado = await obtenerClasificaciones([equipoId], usuarioPruebaId)

    expect(resultado.map((c) => c.competicionId)).toEqual([vigente, terminadaDespues, terminadaAntes])
  })

  it('bugfix #1030: los resultados siguen el mismo orden de competiciones', async () => {
    const equipoId = await crearEquipoDePrueba()
    const terminada = await crearCompeticionDePrueba(equipoId, { nombre: 'Fase 1', fechaFin: '2020-01-31' })
    const vigente = await crearCompeticionDePrueba(equipoId, { nombre: 'Fase final' })
    for (const competicionId of [terminada, vigente]) {
      const { data: evento, error } = await admin
        .from('eventos')
        .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: '2026-10-11T18:00:00+02:00', estado: 'pendiente' })
        .select('id')
        .single()
      if (error || !evento) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
      await admin.from('partidos').insert({
        evento_id: evento.id,
        rival: 'CV Leganés',
        es_local: true,
        competicion_id: competicionId,
        origen: 'sincronizado',
        external_id: `m-${randomUUID()}`,
        estado: 'finalizado',
      })
    }

    const resultado = await obtenerResultados([equipoId], usuarioPruebaId)

    expect(resultado.map((r) => r.competicionId)).toEqual([vigente, terminada])
  })

  it('devuelve las filas ordenadas por posición, con la etiqueta de la competición', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, { nombre: 'Liga de prueba' })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Segundo', equipoId: null, posicion: 2, puntos: 8 })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Primero', equipoId, posicion: 1, puntos: 10 })

    const resultado = await obtenerClasificaciones([equipoId], usuarioPruebaId)

    expect(resultado).toHaveLength(1)
    expect(resultado[0].equipoId).toBe(equipoId)
    expect(resultado[0].competicionId).toBe(competicionId)
    expect(resultado[0].competicionEtiqueta).toBe('Liga de prueba')
    expect(resultado[0].filas.map((f) => f.equipoNombre)).toEqual(['Primero', 'Segundo'])
    expect(resultado[0].filas[0].equipoId).toBe(equipoId)
  })

  // Issue #518: la etiqueta debe llevar el tipo de competición delante,
  // mismo criterio que `etiquetaCompeticion` (issue #513) — se había
  // quedado sin consultar `tipo_competicion` en esta lib.
  it('antepone el tipo de competición a la etiqueta cuando lo hay', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, { nombre: 'Liga de prueba', tipoCompeticion: 'Federadas' })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Primero', equipoId, posicion: 1, puntos: 10 })

    const resultado = await obtenerClasificaciones([equipoId], usuarioPruebaId)

    expect(resultado[0].competicionEtiqueta).toBe('Federadas · Liga de prueba')
  })

  it('agrupa varios equipos propios en entradas independientes', async () => {
    const equipoA = await crearEquipoDePrueba()
    const equipoB = await crearEquipoDePrueba()
    const competicionA = await crearCompeticionDePrueba(equipoA)
    const competicionB = await crearCompeticionDePrueba(equipoB)
    await insertarFilaClasificacion(competicionA, { equipoNombre: 'Equipo A', equipoId: equipoA, posicion: 1, puntos: 10 })
    await insertarFilaClasificacion(competicionB, { equipoNombre: 'Equipo B', equipoId: equipoB, posicion: 3, puntos: 4 })

    const resultado = await obtenerClasificaciones([equipoA, equipoB], usuarioPruebaId)

    expect(resultado.map((c) => c.equipoId).sort()).toEqual([equipoA, equipoB].sort())
  })

  // Issue #477: clubIdExterno viaja hasta FilaClasificacion para poder
  // resolver el escudo (/api/escudos/[clubIdExterno]); null cuando la fila
  // no tiene id de club (ManualAdapter/CSVAdapter, o filas sincronizadas
  // antes de la #477).
  it('expone clubIdExterno por fila, null cuando no hay id de club', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Con escudo', posicion: 1, puntos: 10, clubIdExterno: '21' })
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Sin escudo', posicion: 2, puntos: 8 })

    const resultado = await obtenerClasificaciones([equipoId], usuarioPruebaId)

    const filas = resultado[0].filas
    expect(filas.find((f) => f.equipoNombre === 'Con escudo')?.clubIdExterno).toBe('21')
    expect(filas.find((f) => f.equipoNombre === 'Sin escudo')?.clubIdExterno).toBeNull()
  })

  // Issue #505: proveedorCode viaja por fila junto a clubIdExterno, para
  // poder construir /api/escudos/[proveedor]/[clubIdExterno].
  it('expone proveedorCode por fila, el code del proveedor de la competición', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Fila', posicion: 1, puntos: 10 })

    const resultado = await obtenerClasificaciones([equipoId], usuarioPruebaId)

    expect(resultado[0].filas[0].proveedorCode).toBe('manual')
  })

  // Feature #742: el desglose de la clasificación completa, en las dos
  // lecturas; null en las filas que no lo tienen (Manual/CSV o anteriores).
  it('expone el desglose de la clasificación completa, null donde no lo hay', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await insertarFilaClasificacion(competicionId, { equipoNombre: 'Sin desglose', posicion: 2, puntos: 8 })
    const { error } = await admin.from('clasificaciones').insert({
      competicion_id: competicionId,
      equipo_nombre: 'Con desglose',
      posicion: 1,
      puntos: 13,
      partidos_jugados: 5,
      partidos_ganados: 4,
      partidos_perdidos: 1,
      partidos_ganados_3: 3,
      partidos_ganados_2: 1,
      partidos_perdidos_1: 1,
      partidos_perdidos_0: 0,
      sets_favor: 14,
      sets_contra: 7,
      puntos_favor: 480,
      puntos_contra: 410,
    })
    if (error) throw new Error(error.message)

    const desglose = {
      partidosGanados3: 3,
      partidosGanados2: 1,
      partidosPerdidos1: 1,
      partidosPerdidos0: 0,
      setsFavor: 14,
      setsContra: 7,
      puntosFavor: 480,
      puntosContra: 410,
    }
    const sinDesglose = {
      partidosGanados3: null,
      partidosGanados2: null,
      partidosPerdidos1: null,
      partidosPerdidos0: null,
      setsFavor: null,
      setsContra: null,
      puntosFavor: null,
      puntosContra: null,
    }

    const [clasificacion] = await obtenerClasificaciones([equipoId], usuarioPruebaId)
    expect(clasificacion.filas[0]).toMatchObject({ equipoNombre: 'Con desglose', ...desglose })
    expect(clasificacion.filas[1]).toMatchObject({ equipoNombre: 'Sin desglose', ...sinDesglose })

    const filas = await conTransaccion((client) => obtenerFilasClasificacion(client, competicionId), usuarioPruebaId)
    expect(filas).toEqual(clasificacion.filas)
  })
})
