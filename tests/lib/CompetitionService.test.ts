import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { CSVAdapter } from '@/lib/competiciones/proveedores/CSVAdapter'
import { ManualAdapter } from '@/lib/competiciones/proveedores/ManualAdapter'
import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  FixtureDTO,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from '@/lib/competiciones/proveedores/CompetitionProvider'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Issue #358 (Fase A del análisis #356): CompetitionService recibe el
// CompetitionProvider ya construido (inyección de dependencia, ver el plan
// de la issue) — este stub sustituye a ManualAdapter/CSVAdapter en los
// tests que necesitan controlar exactamente qué devuelve cada método
// (clasificaciones, errores), sin depender del formato de un CSV real.
class ProveedorPrueba implements CompetitionProvider {
  constructor(
    private readonly opciones: {
      catalogo?: CompeticionCatalogoDTO[]
      fixtures?: FixtureDTO[]
      resultados?: ResultadoDTO[]
      clasificacion?: ClasificacionDTO[]
      errorEnFixtures?: string
      // Issue #524: resultado de buscarPorId() — `undefined` deja el campo
      // fuera de este objeto de opciones (no confundir con "sin implementar",
      // que se prueba con ManualAdapter, sin este método en absoluto).
      busquedaPorId?: CompeticionCatalogoDTO | null
    } = {}
  ) {}

  async listCompetitions(): Promise<CompeticionCatalogoDTO[]> {
    return this.opciones.catalogo ?? []
  }

  async buscarPorId(): Promise<CompeticionCatalogoDTO | null> {
    return this.opciones.busquedaPorId ?? null
  }

  async getFixtures(): Promise<FixtureDTO[]> {
    if (this.opciones.errorEnFixtures) throw new Error(this.opciones.errorEnFixtures)
    return this.opciones.fixtures ?? []
  }

  async getResults(): Promise<ResultadoDTO[]> {
    return this.opciones.resultados ?? []
  }

  async getStandings(): Promise<ClasificacionDTO[]> {
    return this.opciones.clasificacion ?? []
  }
}

async function crearEquipoDePrueba(): Promise<string> {
  const nombre = `Equipo de prueba ${randomUUID()}`
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id, nombre').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  limpieza.equipo(data.id as string)
  return data.id as string
}

// Sembrado por la migración de la #357 (migrations/1790013705627_357-modelo-
// datos-competiciones.sql) — no tiene un id fijo, hay que resolverlo por
// `code`. Sirve como `proveedor_id` en todos los tests: qué adaptador
// implementa de verdad la sincronización lo decide el `CompetitionProvider`
// inyectado, no esta fila (ver "Inyección de dependencia" en el plan).
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(
  equipoId: string,
  proveedorId: string,
  externalId: string,
  temporadaExterna: string
): Promise<string> {
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: externalId, temporada_externa: temporadaExterna })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

describe('CompetitionService.actualizarCatalogo', () => {
  it('vuelca listCompetitions en catalogo_competiciones_proveedor y una segunda llamada actualiza en vez de duplicar', async () => {
    const proveedorId = await obtenerProveedorManualId()
    const externalId = `cat-${randomUUID()}`
    const temporadaExterna = `temporada-${randomUUID()}`

    try {
      const resultado1 = await accionComo('admin', () =>
        new CompetitionService(
          new ProveedorPrueba({
            catalogo: [
              { externalId, temporadaExterna, categoria: 'senior', genero: 'femenino', division: '1', grupo: 'A', tipoCompeticion: 'Federadas' },
            ],
          })
        ).actualizarCatalogo(proveedorId, temporadaExterna)
      )
      expect(resultado1).toEqual({ ok: true })

      const { data: filas1 } = await admin
        .from('catalogo_competiciones_proveedor')
        .select('grupo, tipo_competicion')
        .eq('proveedor_id', proveedorId)
        .eq('external_id', externalId)
      expect(filas1).toHaveLength(1)
      expect(filas1![0].grupo).toBe('A')
      expect(filas1![0].tipo_competicion).toBe('Federadas')

      const resultado2 = await accionComo('admin', () =>
        new CompetitionService(
          new ProveedorPrueba({
            catalogo: [
              { externalId, temporadaExterna, categoria: 'senior', genero: 'femenino', division: '1', grupo: 'B', tipoCompeticion: 'Copa CAM' },
            ],
          })
        ).actualizarCatalogo(proveedorId, temporadaExterna)
      )
      expect(resultado2).toEqual({ ok: true })

      const { data: filas2 } = await admin
        .from('catalogo_competiciones_proveedor')
        .select('grupo, tipo_competicion')
        .eq('proveedor_id', proveedorId)
        .eq('external_id', externalId)
      expect(filas2).toHaveLength(1)
      expect(filas2![0].grupo).toBe('B')
      expect(filas2![0].tipo_competicion).toBe('Copa CAM')
    } finally {
      await admin.from('catalogo_competiciones_proveedor').delete().eq('proveedor_id', proveedorId).eq('external_id', externalId)
    }
  })
})

// Issue #524: vía de escape cuando listCompetitions() no trae una
// competición que el club sí tiene de verdad (relación equipo↔club↔grupo
// perdida en el sistema del proveedor) — el admin busca por id conocido.
describe('CompetitionService.buscarCompeticionPorId (issue #524)', () => {
  it('si el proveedor encuentra la competición, la añade a catalogo_competiciones_proveedor y la devuelve', async () => {
    const proveedorId = await obtenerProveedorManualId()
    const externalId = `busq-${randomUUID()}`
    const temporadaExterna = `temporada-${randomUUID()}`
    const competicionEncontrada: CompeticionCatalogoDTO = {
      externalId,
      temporadaExterna,
      categoria: 'senior',
      genero: 'masculino',
      division: '1ª división',
      grupo: 'Unico',
      tipoCompeticion: 'Federadas',
    }

    try {
      const resultado = await accionComo('admin', () =>
        new CompetitionService(new ProveedorPrueba({ busquedaPorId: competicionEncontrada })).buscarCompeticionPorId(
          proveedorId,
          externalId
        )
      )
      expect(resultado).toEqual({ ok: true, competicion: competicionEncontrada })

      const { data: filas } = await admin
        .from('catalogo_competiciones_proveedor')
        .select('grupo, tipo_competicion')
        .eq('proveedor_id', proveedorId)
        .eq('external_id', externalId)
      expect(filas).toHaveLength(1)
      expect(filas![0].grupo).toBe('Unico')
      expect(filas![0].tipo_competicion).toBe('Federadas')
    } finally {
      await admin.from('catalogo_competiciones_proveedor').delete().eq('proveedor_id', proveedorId).eq('external_id', externalId)
    }
  })

  it('si el proveedor no encuentra ninguna competición con ese id, no escribe nada y devuelve error', async () => {
    const proveedorId = await obtenerProveedorManualId()
    const externalId = `busq-${randomUUID()}`

    const resultado = await accionComo('admin', () =>
      new CompetitionService(new ProveedorPrueba({ busquedaPorId: null })).buscarCompeticionPorId(proveedorId, externalId)
    )
    expect(resultado.ok).toBe(false)

    const { data: filas } = await admin
      .from('catalogo_competiciones_proveedor')
      .select('id')
      .eq('proveedor_id', proveedorId)
      .eq('external_id', externalId)
    expect(filas).toHaveLength(0)
  })

  it('un proveedor sin buscarPorId (ManualAdapter/CSVAdapter) devuelve un error explícito', async () => {
    const proveedorId = await obtenerProveedorManualId()

    const resultado = await accionComo('admin', () => new CompetitionService(new ManualAdapter()).buscarCompeticionPorId(proveedorId, 'x'))

    expect(resultado.ok).toBe(false)
  })

  it('un entrenador no puede buscar por id ni añadirla al catálogo', async () => {
    const proveedorId = await obtenerProveedorManualId()
    const externalId = `busq-${randomUUID()}`
    const competicionEncontrada: CompeticionCatalogoDTO = {
      externalId,
      temporadaExterna: '2025-2026',
      categoria: null,
      genero: null,
      division: null,
      grupo: null,
      tipoCompeticion: null,
    }

    const resultado = await accionComo('entrenadorPrincipal', () =>
      new CompetitionService(new ProveedorPrueba({ busquedaPorId: competicionEncontrada })).buscarCompeticionPorId(proveedorId, externalId)
    )
    expect(resultado.ok).toBe(false)

    const { data: filas } = await admin
      .from('catalogo_competiciones_proveedor')
      .select('id')
      .eq('proveedor_id', proveedorId)
      .eq('external_id', externalId)
    expect(filas).toHaveLength(0)
  })
})

describe('CompetitionService.sincronizarCompeticion — fixtures (CSVAdapter)', () => {
  it('crea eventos+partidos desde un CSV, deduplica por external_id en una segunda sincronización, y marca finalizado el partido jugado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalIdPartido1 = `p1-${randomUUID()}`
    const externalIdPartido2 = `p2-${randomUUID()}`
    const csv =
      'external_id;jornada;rival;es_local;fecha;hora;lugar;jugado\n' +
      `${externalIdPartido1};Jornada 1;Rival Uno;local;2030-10-05;18:00;;no\n` +
      `${externalIdPartido2};Jornada 2;Rival Dos;visitante;2030-10-12;19:30;Pabellón rival;si\n`

    const servicio = new CompetitionService(new CSVAdapter(csv, ZONA_HORARIA_POR_DEFECTO))
    const resultado = await accionComo('admin', () => servicio.sincronizarCompeticion(competicionId))
    expect(resultado).toEqual({ ok: true })

    const { data: partidos } = await admin
      .from('partidos')
      .select('rival, es_local, lugar, jornada, external_id, estado, origen')
      .eq('competicion_id', competicionId)
    expect(partidos).toHaveLength(2)

    const partido1 = partidos!.find((p) => p.external_id === externalIdPartido1)
    expect(partido1?.rival).toBe('Rival Uno')
    expect(partido1?.es_local).toBe(true)
    expect(partido1?.jornada).toBe('Jornada 1')
    expect(partido1?.origen).toBe('sincronizado')
    expect(partido1?.estado).not.toBe('finalizado')

    const partido2 = partidos!.find((p) => p.external_id === externalIdPartido2)
    expect(partido2?.es_local).toBe(false)
    expect(partido2?.lugar).toBe('Pabellón rival')
    expect(partido2?.estado).toBe('finalizado')

    // Segunda sincronización con el mismo CSV: no duplica (dedup por external_id)
    const resultado2 = await accionComo('admin', () => servicio.sincronizarCompeticion(competicionId))
    expect(resultado2).toEqual({ ok: true })
    const { data: partidosTrasSegunda } = await admin.from('partidos').select('id').eq('competicion_id', competicionId)
    expect(partidosTrasSegunda).toHaveLength(2)
  })
})

describe('CompetitionService.sincronizarCompeticion — limpieza de obsoletos (issue #483)', () => {
  it('borra el partido (y su evento) cuyo external_id ya no aparece en el proveedor', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalIdVigente = `v-${randomUUID()}`
    const externalIdObsoleto = `o-${randomUUID()}`
    const csvInicial =
      'external_id;jornada;rival;es_local;fecha;hora;lugar;jugado\n' +
      `${externalIdObsoleto};Jornada 1;Rival viejo;local;2030-10-05;18:00;;no\n` +
      `${externalIdVigente};Jornada 2;Rival nuevo;local;2030-10-12;18:00;;no\n`
    await accionComo('admin', () => new CompetitionService(new CSVAdapter(csvInicial, ZONA_HORARIA_POR_DEFECTO)).sincronizarCompeticion(competicionId))

    const { data: trasPrimera } = await admin.from('partidos').select('external_id').eq('competicion_id', competicionId)
    expect(trasPrimera).toHaveLength(2)

    // El proveedor "corrige" el calendario: el partido obsoleto ya no aparece
    // (visto en Producción con FMVB tras reprogramar un encuentro con un id
    // nuevo, issue #483).
    const csvCorregido =
      'external_id;jornada;rival;es_local;fecha;hora;lugar;jugado\n' +
      `${externalIdVigente};Jornada 2;Rival nuevo;local;2030-10-12;18:00;;no\n`
    const resultado = await accionComo('admin', () =>
      new CompetitionService(new CSVAdapter(csvCorregido, ZONA_HORARIA_POR_DEFECTO)).sincronizarCompeticion(competicionId)
    )
    expect(resultado).toEqual({ ok: true })

    const { data: trasSegunda } = await admin.from('partidos').select('external_id').eq('competicion_id', competicionId)
    expect(trasSegunda).toHaveLength(1)
    expect(trasSegunda![0].external_id).toBe(externalIdVigente)

    const { data: eventosRestantes } = await admin.from('eventos').select('id').eq('equipo_id', equipoId)
    expect(eventosRestantes).toHaveLength(1)
  })

  it('no borra nada si el proveedor devuelve fixtures y resultados vacíos (probable fallo transitorio)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalId = `x-${randomUUID()}`
    const csv = 'external_id;jornada;rival;es_local;fecha;hora;lugar;jugado\n' + `${externalId};Jornada 1;Rival;local;2030-10-05;18:00;;no\n`
    await accionComo('admin', () => new CompetitionService(new CSVAdapter(csv, ZONA_HORARIA_POR_DEFECTO)).sincronizarCompeticion(competicionId))

    const resultado = await accionComo('admin', () =>
      new CompetitionService(new ProveedorPrueba({})).sincronizarCompeticion(competicionId)
    )
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('partidos').select('external_id').eq('competicion_id', competicionId)
    expect(data).toHaveLength(1)
    expect(data![0].external_id).toBe(externalId)
  })
})

describe('CompetitionService.sincronizarCompeticion — sets (issue #467)', () => {
  it('persiste sets_favor/sets_contra por partido cuando el proveedor los distingue', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalIdGanado = `g-${randomUUID()}`
    const externalIdPerdido = `p-${randomUUID()}`

    const resultado = await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          fixtures: [
            {
              externalId: externalIdGanado,
              rival: 'Rival ganado',
              fechaHoraISO: '2030-10-05T18:00:00+02:00',
              esLocal: true,
              jornada: '1',
              lugar: null,
              clubIdExterno: null,
              rivalClubIdExterno: null,
            },
            {
              externalId: externalIdPerdido,
              rival: 'Rival perdido',
              fechaHoraISO: '2030-10-12T18:00:00+02:00',
              esLocal: false,
              jornada: '2',
              lugar: null,
              clubIdExterno: null,
              rivalClubIdExterno: null,
            },
          ],
          resultados: [
            {
              externalId: externalIdGanado,
              estado: 'finalizado',
              setsFavor: 3,
              setsContra: 1,
              detalleSets: [
                { favor: 25, contra: 20 },
                { favor: 17, contra: 25 },
                { favor: 25, contra: 18 },
                { favor: 25, contra: 23 },
              ],
            },
            { externalId: externalIdPerdido, estado: 'finalizado', setsFavor: 0, setsContra: 3 },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )
    expect(resultado).toEqual({ ok: true })

    const { data: partidos } = await admin
      .from('partidos')
      .select(
        'external_id, sets_favor, sets_contra, set1_favor, set1_contra, set2_favor, set2_contra, set3_favor, set3_contra, set4_favor, set4_contra, set5_favor, set5_contra'
      )
      .eq('competicion_id', competicionId)

    expect(partidos!.find((p) => p.external_id === externalIdGanado)).toMatchObject({
      sets_favor: 3,
      sets_contra: 1,
      set1_favor: 25,
      set1_contra: 20,
      set2_favor: 17,
      set2_contra: 25,
      set3_favor: 25,
      set3_contra: 18,
      set4_favor: 25,
      set4_contra: 23,
      set5_favor: null,
      set5_contra: null,
    })
    // Issue #488: sin detalleSets del proveedor, las 5 parejas de columnas quedan en null (solo se toca sets_favor/sets_contra).
    expect(partidos!.find((p) => p.external_id === externalIdPerdido)).toMatchObject({
      sets_favor: 0,
      sets_contra: 3,
      set1_favor: null,
      set1_contra: null,
    })
  })

  it('un proveedor que solo distingue estado (CSVAdapter) no toca sets_favor/sets_contra', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalId = `csv-${randomUUID()}`
    const csv = 'external_id;jornada;rival;es_local;fecha;hora;lugar;jugado\n' + `${externalId};Jornada 1;Rival;local;2030-10-05;18:00;;si\n`

    const resultado = await accionComo('admin', () => new CompetitionService(new CSVAdapter(csv, ZONA_HORARIA_POR_DEFECTO)).sincronizarCompeticion(competicionId))
    expect(resultado).toEqual({ ok: true })

    const { data: partido } = await admin
      .from('partidos')
      .select('sets_favor, sets_contra')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    expect(partido).toMatchObject({ sets_favor: null, sets_contra: null })
  })
})

describe('CompetitionService.sincronizarCompeticion — acta irregular (feature #769)', () => {
  function fixture(externalId: string, rival: string, fechaHoraISO: string): FixtureDTO {
    return { externalId, rival, fechaHoraISO, esLocal: true, jornada: '1', lugar: null, clubIdExterno: null, rivalClubIdExterno: null }
  }

  async function alertasDeLaCompeticion(competicionId: string) {
    const { data: partidos } = await admin.from('partidos').select('id').eq('competicion_id', competicionId)
    const { data } = await admin
      .from('operaciones')
      .select('id, partido_id, area_responsable, descripcion')
      .eq('tipo', 'alerta')
      .in('partido_id', (partidos ?? []).map((p) => p.id as string))
    for (const fila of data ?? []) limpieza.operacion(fila.id as string)
    return data ?? []
  }

  it('un partido finalizado sin ganador queda confirmado y sin marcador, con una sola alerta; al corregirse el acta se finaliza', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalIdIrregular = `i-${randomUUID()}`
    const externalIdRegular = `r-${randomUUID()}`
    const fixtures = [
      fixture(externalIdIrregular, 'CVLEGANES.COM', '2026-10-11T18:00:00+02:00'),
      fixture(externalIdRegular, 'Rival regular', '2026-10-04T18:00:00+02:00'),
    ]
    const sincronizar = (resultados: ResultadoDTO[]) =>
      accionComo('admin', () => new CompetitionService(new ProveedorPrueba({ fixtures, resultados })).sincronizarCompeticion(competicionId))
    const leerPartido = async (externalId: string) => {
      const { data } = await admin
        .from('partidos')
        .select('estado, sets_favor, sets_contra, set1_favor')
        .eq('competicion_id', competicionId)
        .eq('external_id', externalId)
        .single()
      return data
    }

    const regular: ResultadoDTO = { externalId: externalIdRegular, estado: 'finalizado', setsFavor: 3, setsContra: 2 }
    const irregular: ResultadoDTO = { externalId: externalIdIrregular, estado: 'finalizado', setsFavor: 0, setsContra: 0 }

    expect(await sincronizar([irregular, regular])).toEqual({ ok: true })
    expect(await leerPartido(externalIdIrregular)).toMatchObject({ estado: 'confirmado', sets_favor: null, sets_contra: null })
    expect(await leerPartido(externalIdRegular)).toMatchObject({ estado: 'finalizado', sets_favor: 3, sets_contra: 2 })

    const alertas = await alertasDeLaCompeticion(competicionId)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].area_responsable).toBe('Administración')
    expect(alertas[0].descripcion).toMatch(/^Partido informado como terminado, pero con situación de acta irregular: .* - CVLEGANES\.COM, 11\/10\/2026 18:00$/)

    // Resincronizar con el acta todavía irregular no duplica la alerta.
    expect(await sincronizar([irregular, regular])).toEqual({ ok: true })
    expect(await alertasDeLaCompeticion(competicionId)).toHaveLength(1)

    // La federación corrige el acta: se finaliza con su marcador.
    expect(await sincronizar([{ ...irregular, setsFavor: 3, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }] }, regular])).toEqual({ ok: true })
    expect(await leerPartido(externalIdIrregular)).toMatchObject({ estado: 'finalizado', sets_favor: 3, sets_contra: 1, set1_favor: 25 })
    expect(await alertasDeLaCompeticion(competicionId)).toHaveLength(1)
  })

  it('si el acta se vuelve irregular tras un marcador válido, quita el marcador ya guardado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const externalId = `i-${randomUUID()}`
    const fixtures = [fixture(externalId, 'Rival', '2026-10-11T18:00:00+02:00')]
    const sincronizar = (resultados: ResultadoDTO[]) =>
      accionComo('admin', () => new CompetitionService(new ProveedorPrueba({ fixtures, resultados })).sincronizarCompeticion(competicionId))

    await sincronizar([{ externalId, estado: 'finalizado', setsFavor: 3, setsContra: 0, detalleSets: [{ favor: 25, contra: 10 }] }])
    expect(await sincronizar([{ externalId, estado: 'finalizado', setsFavor: 1, setsContra: 2 }])).toEqual({ ok: true })

    const { data: partido } = await admin
      .from('partidos')
      .select('estado, sets_favor, sets_contra, set1_favor')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    expect(partido).toEqual({ estado: 'confirmado', sets_favor: null, sets_contra: null, set1_favor: null })
    expect(await alertasDeLaCompeticion(competicionId)).toHaveLength(1)
  })
})

describe('CompetitionService.sincronizarCompeticion — sets por partido y fecha de fin (feature #764)', () => {
  function fixture(externalId: string): FixtureDTO {
    return { externalId, rival: 'Rival', fechaHoraISO: '2026-10-11T18:00:00+02:00', esLocal: true, jornada: '1', lugar: null, clubIdExterno: null, rivalClubIdExterno: null }
  }

  async function competicionCon(campos: Record<string, unknown>): Promise<string> {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const { error } = await admin.from('competiciones').update(campos).eq('id', competicionId)
    if (error) throw new Error(`No se pudo configurar la competición de prueba: ${error.message}`)
    return competicionId
  }

  async function sincronizarUno(competicionId: string, resultado: ResultadoDTO) {
    const servicio = new CompetitionService(new ProveedorPrueba({ fixtures: [fixture(resultado.externalId)], resultados: [resultado] }))
    const respuesta = await accionComo('admin', () => servicio.sincronizarCompeticion(competicionId))
    const { data: partidos } = await admin.from('partidos').select('id, estado, sets_favor, sets_contra').eq('competicion_id', competicionId)
    const { data: alertas } = await admin
      .from('operaciones')
      .select('id')
      .eq('tipo', 'alerta')
      .in('partido_id', (partidos ?? []).map((p) => p.id as string))
    for (const fila of alertas ?? []) limpieza.operacion(fila.id as string)
    return { respuesta, partido: partidos?.[0] ?? null, alertas: alertas ?? [] }
  }

  it('a 3 sets, un 2-1 finalizado es válido y no genera alerta', async () => {
    const competicionId = await competicionCon({ sets_por_partido: 3 })

    const { respuesta, partido, alertas } = await sincronizarUno(competicionId, { externalId: `r-${randomUUID()}`, estado: 'finalizado', setsFavor: 2, setsContra: 1 })

    expect(respuesta).toEqual({ ok: true })
    expect(partido).toMatchObject({ estado: 'finalizado', sets_favor: 2, sets_contra: 1 })
    expect(alertas).toHaveLength(0)
  })

  it('a 3 sets, un 1-0 finalizado es acta irregular', async () => {
    const competicionId = await competicionCon({ sets_por_partido: 3 })

    const { partido, alertas } = await sincronizarUno(competicionId, { externalId: `i-${randomUUID()}`, estado: 'finalizado', setsFavor: 1, setsContra: 0 })

    expect(partido).toMatchObject({ estado: 'confirmado', sets_favor: null, sets_contra: null })
    expect(alertas).toHaveLength(1)
  })

  it('sin número fijo de sets, cualquier finalizado se guarda tal cual', async () => {
    const competicionId = await competicionCon({ sets_por_partido: null })

    const { partido, alertas } = await sincronizarUno(competicionId, { externalId: `a-${randomUUID()}`, estado: 'finalizado', setsFavor: 1, setsContra: 0 })

    expect(partido).toMatchObject({ estado: 'finalizado', sets_favor: 1, sets_contra: 0 })
    expect(alertas).toHaveLength(0)
  })

  it('pasada la fecha de fin, no sincroniza ni deja rastro en el historial; el mismo día de fin, sí', async () => {
    const terminadaId = await competicionCon({ fecha_fin: '2020-01-31' })

    const { respuesta, partido } = await sincronizarUno(terminadaId, { externalId: `t-${randomUUID()}`, estado: 'finalizado', setsFavor: 3, setsContra: 0 })

    expect(respuesta).toEqual({ ok: false, error: expect.stringMatching(/terminó el 31\/01\/2020/) })
    expect(partido).toBeNull()
    const { count } = await admin.from('historial_sincronizaciones_competicion').select('id', { count: 'exact', head: true }).eq('competicion_id', terminadaId)
    expect(count).toBe(0)
    const { data: fila } = await admin.from('competiciones').select('estado_sync').eq('id', terminadaId).single()
    expect(fila?.estado_sync).toBe('pendiente')

    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
    const vigenteId = await competicionCon({ fecha_fin: hoy })
    const vigente = await sincronizarUno(vigenteId, { externalId: `v-${randomUUID()}`, estado: 'finalizado', setsFavor: 3, setsContra: 0 })
    expect(vigente.respuesta).toEqual({ ok: true })
  })

  it('la base de datos rechaza playa a 5 sets', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const { data, error } = await admin
      .from('competiciones')
      .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: `p-${randomUUID()}`, modalidad: 'playa', sets_por_partido: 5 })
      .select('id')
    for (const fila of data ?? []) limpieza.competicion(fila.id as string)
    expect(error?.message).toMatch(/competiciones_sets_playa_check/)
  })
})

describe('CompetitionService.sincronizarCompeticion — escudos (issue #460)', () => {
  it('persiste club_id_externo/rival_club_id_externo al crear y al actualizar un partido ya existente', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalId = `esc-${randomUUID()}`
    const fixtureBase: FixtureDTO = {
      externalId,
      rival: 'Rival con escudo',
      fechaHoraISO: '2030-10-05T18:00:00+02:00',
      esLocal: true,
      jornada: '1',
      lugar: null,
      clubIdExterno: '21',
      rivalClubIdExterno: '30',
    }

    await accionComo('admin', () =>
      new CompetitionService(new ProveedorPrueba({ fixtures: [fixtureBase] })).sincronizarCompeticion(competicionId)
    )

    const { data: creado } = await admin
      .from('partidos')
      .select('club_id_externo, rival_club_id_externo')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    expect(creado).toMatchObject({ club_id_externo: '21', rival_club_id_externo: '30' })

    // Segunda sincronización con un rival distinto (p. ej. el CSV/proveedor cambió de id): debe actualizar, no solo insertar.
    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({ fixtures: [{ ...fixtureBase, rivalClubIdExterno: '99' }] })
      ).sincronizarCompeticion(competicionId)
    )

    const { data: actualizado } = await admin
      .from('partidos')
      .select('club_id_externo, rival_club_id_externo')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    expect(actualizado).toMatchObject({ club_id_externo: '21', rival_club_id_externo: '99' })
  })
})

describe('CompetitionService.sincronizarCompeticion — fecha por confirmar (feature #689)', () => {
  it('crea el partido sin programar marcado como fecha por confirmar y, al programarse, le pone fecha y lugar y quita la marca', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalId = `fpc-${randomUUID()}`
    const sinProgramar: FixtureDTO = {
      externalId,
      rival: 'Rival sin programar',
      fechaHoraISO: '2030-11-10T00:00:00+01:00',
      esLocal: false,
      jornada: '6',
      lugar: null,
      clubIdExterno: '21',
      rivalClubIdExterno: '30',
      fechaPorConfirmar: true,
    }

    await accionComo('admin', () =>
      new CompetitionService(new ProveedorPrueba({ fixtures: [sinProgramar] })).sincronizarCompeticion(competicionId)
    )

    const leer = async () => {
      const { data } = await admin
        .from('partidos')
        .select('fecha_por_confirmar, lugar, eventos(fecha_hora)')
        .eq('competicion_id', competicionId)
        .eq('external_id', externalId)
        .single()
      return data as unknown as { fecha_por_confirmar: boolean; lugar: string | null; eventos: { fecha_hora: string } }
    }

    const creado = await leer()
    expect(creado.fecha_por_confirmar).toBe(true)
    expect(new Date(creado.eventos.fecha_hora).toISOString()).toBe('2030-11-09T23:00:00.000Z')

    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          fixtures: [{ ...sinProgramar, fechaHoraISO: '2030-11-09T17:30:00+01:00', lugar: 'PABELLÓN RIVAL', fechaPorConfirmar: false }],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const programado = await leer()
    expect(programado.fecha_por_confirmar).toBe(false)
    expect(programado.lugar).toBe('PABELLÓN RIVAL')
    expect(new Date(programado.eventos.fecha_hora).toISOString()).toBe('2030-11-09T16:30:00.000Z')
  })

  it('un proveedor que no distingue la marca (sin fechaPorConfirmar) deja el partido con fecha real', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const externalId = `fpc-${randomUUID()}`
    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          fixtures: [
            {
              externalId,
              rival: 'Rival',
              fechaHoraISO: '2030-11-09T17:30:00+01:00',
              esLocal: true,
              jornada: '1',
              lugar: null,
              clubIdExterno: null,
              rivalClubIdExterno: null,
            },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const { data } = await admin
      .from('partidos')
      .select('fecha_por_confirmar')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    expect(data).toMatchObject({ fecha_por_confirmar: false })
  })
})

describe('CompetitionService.sincronizarCompeticion — clasificaciones', () => {
  it('reemplaza el snapshot completo en cada sincronización', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const { data: equipo } = await admin.from('equipos').select('nombre').eq('id', equipoId).single()
    const nombreEquipoPropio = equipo!.nombre as string

    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          clasificacion: [
            {
              equipoNombre: nombreEquipoPropio,
              posicion: 1,
              puntos: 10,
              partidosJugados: 4,
              partidosGanados: 4,
              partidosPerdidos: 0,
              clubIdExterno: null,
              esEquipoPropio: false,
            },
            {
              equipoNombre: 'Otro equipo',
              posicion: 2,
              puntos: 8,
              partidosJugados: 4,
              partidosGanados: 3,
              partidosPerdidos: 1,
              clubIdExterno: null,
              esEquipoPropio: false,
            },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const { data: primeras } = await admin
      .from('clasificaciones')
      .select('equipo_nombre, equipo_id')
      .eq('competicion_id', competicionId)
    expect(primeras).toHaveLength(2)
    expect(primeras!.find((f) => f.equipo_nombre === nombreEquipoPropio)?.equipo_id).toBe(equipoId)
    expect(primeras!.find((f) => f.equipo_nombre === 'Otro equipo')?.equipo_id).toBeNull()

    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          clasificacion: [
            {
              equipoNombre: 'Solo este equipo',
              posicion: 1,
              puntos: 12,
              partidosJugados: 5,
              partidosGanados: 5,
              partidosPerdidos: 0,
              clubIdExterno: null,
              esEquipoPropio: false,
            },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const { data: segundas } = await admin.from('clasificaciones').select('equipo_nombre').eq('competicion_id', competicionId)
    expect(segundas).toHaveLength(1)
    expect(segundas![0].equipo_nombre).toBe('Solo este equipo')
  })

  // Issue #477: cuando el proveedor distingue id de club (FMVBAdapter),
  // esEquipoPropio prevalece sobre la comparación de equipo_nombre — el
  // nombre de la fila puede no coincidir en absoluto con equipos.nombre y
  // aun así debe resolverse como el equipo propio. También se persiste
  // club_id_externo, usado luego para el escudo.
  it('con esEquipoPropio, identifica el equipo propio por id aunque el nombre no coincida, y persiste club_id_externo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          clasificacion: [
            {
              equipoNombre: 'Nombre completamente distinto de equipos.nombre',
              posicion: 1,
              puntos: 10,
              partidosJugados: 4,
              partidosGanados: 4,
              partidosPerdidos: 0,
              clubIdExterno: '21',
              esEquipoPropio: true,
            },
            {
              equipoNombre: 'Rival',
              posicion: 2,
              puntos: 8,
              partidosJugados: 4,
              partidosGanados: 3,
              partidosPerdidos: 1,
              clubIdExterno: '30',
              esEquipoPropio: false,
            },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const { data: filas } = await admin
      .from('clasificaciones')
      .select('equipo_nombre, equipo_id, club_id_externo')
      .eq('competicion_id', competicionId)
    expect(filas!.find((f) => f.club_id_externo === '21')).toMatchObject({ equipo_id: equipoId })
    expect(filas!.find((f) => f.club_id_externo === '30')).toMatchObject({ equipo_id: null })
  })

  // Feature #742: el desglose de la clasificación completa se guarda tal
  // cual; un proveedor que no lo da (Manual/CSV) lo deja a null.
  it('persiste el desglose de la clasificación completa, null si el proveedor no lo da', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    await accionComo('admin', () =>
      new CompetitionService(
        new ProveedorPrueba({
          clasificacion: [
            {
              equipoNombre: 'Con desglose',
              posicion: 1,
              puntos: 13,
              partidosJugados: 5,
              partidosGanados: 4,
              partidosPerdidos: 1,
              partidosGanados3: 3,
              partidosGanados2: 1,
              partidosPerdidos1: 1,
              partidosPerdidos0: 0,
              setsFavor: 14,
              setsContra: 7,
              puntosFavor: 480,
              puntosContra: 410,
              clubIdExterno: null,
              esEquipoPropio: false,
            },
            {
              equipoNombre: 'Sin desglose',
              posicion: 2,
              puntos: 8,
              partidosJugados: 5,
              partidosGanados: 3,
              partidosPerdidos: 2,
              clubIdExterno: null,
              esEquipoPropio: false,
            },
          ],
        })
      ).sincronizarCompeticion(competicionId)
    )

    const columnas =
      'equipo_nombre, partidos_ganados_3, partidos_ganados_2, partidos_perdidos_1, partidos_perdidos_0, sets_favor, sets_contra, puntos_favor, puntos_contra'
    const { data: filas } = await admin.from('clasificaciones').select(columnas).eq('competicion_id', competicionId)
    expect(filas!.find((f) => f.equipo_nombre === 'Con desglose')).toEqual({
      equipo_nombre: 'Con desglose',
      partidos_ganados_3: 3,
      partidos_ganados_2: 1,
      partidos_perdidos_1: 1,
      partidos_perdidos_0: 0,
      sets_favor: 14,
      sets_contra: 7,
      puntos_favor: 480,
      puntos_contra: 410,
    })
    expect(filas!.find((f) => f.equipo_nombre === 'Sin desglose')).toEqual({
      equipo_nombre: 'Sin desglose',
      partidos_ganados_3: null,
      partidos_ganados_2: null,
      partidos_perdidos_1: null,
      partidos_perdidos_0: null,
      sets_favor: null,
      sets_contra: null,
      puntos_favor: null,
      puntos_contra: null,
    })
  })
})

describe('CompetitionService.sincronizarCompeticion — auditoría', () => {
  it('éxito: registra historial y actualiza estado_sync/ultima_sincronizacion_en', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const resultado = await accionComo('admin', () => new CompetitionService(new ProveedorPrueba({})).sincronizarCompeticion(competicionId))
    expect(resultado).toEqual({ ok: true })

    const { data: competicion } = await admin
      .from('competiciones')
      .select('estado_sync, ultima_sincronizacion_en, ultimo_error')
      .eq('id', competicionId)
      .single()
    expect(competicion?.estado_sync).toBe('sincronizado')
    expect(competicion?.ultima_sincronizacion_en).not.toBeNull()
    expect(competicion?.ultimo_error).toBeNull()

    const { data: historial } = await admin
      .from('historial_sincronizaciones_competicion')
      .select('resultado')
      .eq('competicion_id', competicionId)
    expect(historial).toHaveLength(1)
    expect(historial![0].resultado).toBe('exito')
  })

  it('error: si el proveedor falla, no deja nada a medias, registra el fallo y deja estado_sync=error', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const resultado = await accionComo('admin', () =>
      new CompetitionService(new ProveedorPrueba({ errorEnFixtures: 'CSV de prueba roto' })).sincronizarCompeticion(competicionId)
    )
    expect(resultado.ok).toBe(false)

    const { data: competicion } = await admin
      .from('competiciones')
      .select('estado_sync, ultimo_error')
      .eq('id', competicionId)
      .single()
    expect(competicion?.estado_sync).toBe('error')
    expect(competicion?.ultimo_error).toContain('CSV de prueba roto')

    const { data: partidos } = await admin.from('partidos').select('id').eq('competicion_id', competicionId)
    expect(partidos).toHaveLength(0)

    const { data: historial } = await admin
      .from('historial_sincronizaciones_competicion')
      .select('resultado, detalle')
      .eq('competicion_id', competicionId)
    expect(historial).toHaveLength(1)
    expect(historial![0].resultado).toBe('error')
    expect(historial![0].detalle).toContain('CSV de prueba roto')
  })
})

describe('CompetitionService — permisos', () => {
  it('un entrenador no puede sincronizar ni actualizar el catálogo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')

    const resultadoSync = await accionComo('entrenadorPrincipal', () =>
      new CompetitionService(new ProveedorPrueba({})).sincronizarCompeticion(competicionId)
    )
    expect(resultadoSync.ok).toBe(false)

    const resultadoCatalogo = await accionComo('entrenadorPrincipal', () =>
      new CompetitionService(new ProveedorPrueba({})).actualizarCatalogo(proveedorId, '2025-2026')
    )
    expect(resultadoCatalogo.ok).toBe(false)
  })
})

describe('CompetitionService.sincronizarCompeticion — posición y resultado manual (feature #799)', () => {
  function fixture(externalId: string, rival: string, fechaHoraISO: string): FixtureDTO {
    return { externalId, rival, fechaHoraISO, esLocal: true, jornada: '1', lugar: null, clubIdExterno: null, rivalClubIdExterno: null }
  }

  function filaClasificacion(equipoNombre: string, posicion: number, partidosJugados: number, esEquipoPropio = false): ClasificacionDTO {
    return {
      equipoNombre,
      posicion,
      puntos: 0,
      partidosJugados,
      partidosGanados: 0,
      partidosPerdidos: partidosJugados,
      clubIdExterno: null,
      esEquipoPropio,
    }
  }

  async function leerPartido(competicionId: string, externalId: string) {
    const { data } = await admin
      .from('partidos')
      .select('id, estado, sets_favor, sets_contra, set1_favor, resultado_manual, posicion_propia, posicion_rival')
      .eq('competicion_id', competicionId)
      .eq('external_id', externalId)
      .single()
    return data!
  }

  it('guarda la posición de ambos equipos solo en los partidos que aún no han empezado, y sin jornadas disputadas la deja vacía', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const futuro = `f-${randomUUID()}`
    const pasado = `p-${randomUUID()}`
    const fixtures = [fixture(futuro, 'CV Leganés', '2099-10-11T18:00:00+02:00'), fixture(pasado, 'CV Leganés', '2020-10-11T18:00:00+02:00')]
    const sincronizar = (clasificacion: ClasificacionDTO[]) =>
      accionComo('admin', () => new CompetitionService(new ProveedorPrueba({ fixtures, clasificacion })).sincronizarCompeticion(competicionId))

    expect(await sincronizar([filaClasificacion('Nosotros', 3, 2, true), filaClasificacion('CV LEGANÉS', 5, 2)])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, futuro)).toMatchObject({ posicion_propia: 3, posicion_rival: 5 })
    expect(await leerPartido(competicionId, pasado)).toMatchObject({ posicion_propia: null, posicion_rival: null })

    // Cada sincronización la actualiza mientras no empiece; un rival que no está, sin posición.
    expect(await sincronizar([filaClasificacion('Nosotros', 2, 3, true), filaClasificacion('Otro', 6, 3)])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, futuro)).toMatchObject({ posicion_propia: 2, posicion_rival: null })

    expect(await sincronizar([filaClasificacion('Nosotros', 1, 0, true), filaClasificacion('CV Leganés', 2, 0)])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, futuro)).toMatchObject({ posicion_propia: null, posicion_rival: null })
  })

  it('respeta un resultado manual aunque la federación publique uno válido, y solo lo libera el organizador para ese partido (feature #1022)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const externalId = `m-${randomUUID()}`
    const fixtures = [fixture(externalId, 'Rival', '2026-10-11T18:00:00+02:00')]
    const sincronizar = (resultados: ResultadoDTO[]) =>
      accionComo('admin', () => new CompetitionService(new ProveedorPrueba({ fixtures, resultados })).sincronizarCompeticion(competicionId))

    expect(await sincronizar([{ externalId, estado: 'confirmado' }])).toEqual({ ok: true })
    const { id } = await leerPartido(competicionId, externalId)
    await admin
      .from('partidos')
      .update({ estado: 'finalizado', resultado_manual: true, sets_favor: 3, sets_contra: 1, set1_favor: 25, set1_contra: 20 })
      .eq('id', id)

    // Sin resultado todavía, o con acta irregular: se mantiene el manual.
    expect(await sincronizar([{ externalId, estado: 'confirmado' }])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ estado: 'finalizado', resultado_manual: true, sets_favor: 3, set1_favor: 25 })
    expect(await sincronizar([{ externalId, estado: 'finalizado', setsFavor: 0, setsContra: 0 }])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ estado: 'finalizado', resultado_manual: true, sets_favor: 3, sets_contra: 1 })
    const { data: alertas } = await admin.from('operaciones').select('id').eq('tipo', 'alerta').eq('partido_id', id)
    for (const fila of alertas ?? []) limpieza.operacion(fila.id as string)

    // Un marcador válido de la federación (el acta errónea que motivó la corrección) tampoco lo pisa.
    const oficial: ResultadoDTO = { externalId, estado: 'finalizado', setsFavor: 0, setsContra: 3, detalleSets: [{ favor: 20, contra: 25 }] }
    expect(await sincronizar([oficial])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ estado: 'finalizado', resultado_manual: true, sets_favor: 3, sets_contra: 1, set1_favor: 25 })

    // El organizador pide el oficial de otro partido: el nuestro sigue igual.
    const sincronizarLiberando = (liberarPartidoId: string, resultados: ResultadoDTO[]) =>
      accionComo('admin', () =>
        new CompetitionService(new ProveedorPrueba({ fixtures, resultados })).sincronizarCompeticion(competicionId, { liberarPartidoId })
      )
    expect(await sincronizarLiberando(randomUUID(), [oficial])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ resultado_manual: true, sets_favor: 3 })

    // Pedido para este partido: se descarta el manual y manda el oficial.
    expect(await sincronizarLiberando(id, [oficial])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ estado: 'finalizado', resultado_manual: false, sets_favor: 0, sets_contra: 3, set1_favor: 20 })

    // Sin resultado oficial todavía, queda como cualquier otro: confirmado y sin marcador.
    await admin.from('partidos').update({ estado: 'finalizado', resultado_manual: true, sets_favor: 3, sets_contra: 1 }).eq('id', id)
    expect(await sincronizarLiberando(id, [{ externalId, estado: 'confirmado' }])).toEqual({ ok: true })
    expect(await leerPartido(competicionId, externalId)).toMatchObject({ estado: 'confirmado', resultado_manual: false, sets_favor: null, sets_contra: null })
  })
})

describe('CompetitionService.sincronizarCompeticion — pabellón del club (feature #841)', () => {
  async function crearPabellonDelClub(): Promise<{ pabellonId: string; canchaIds: string[]; nombre: string }> {
    const pabellonId = randomUUID()
    const nombre = `Pabellón de prueba ${pabellonId}`
    const { error } = await admin.from('pabellones').insert({ id: pabellonId, nombre, direccion: `Calle ${pabellonId}` })
    if (error) throw error
    limpieza.pabellon(pabellonId)
    const canchaIds = [randomUUID(), randomUUID()]
    for (const [i, id] of canchaIds.entries()) {
      const { error: errorCancha } = await admin.from('canchas').insert({ id, pabellon_id: pabellonId, nombre: `Cancha ${i + 1}` })
      if (errorCancha) throw errorCancha
    }
    return { pabellonId, canchaIds, nombre }
  }

  function fixtureConLugar(externalId: string, esLocal: boolean, lugar: string | null): FixtureDTO {
    return { externalId, rival: 'Rival', fechaHoraISO: '2099-10-11T18:00:00+02:00', esLocal, jornada: '1', lugar, clubIdExterno: null, rivalClubIdExterno: null }
  }

  async function ocupadasDe(competicionId: string, externalId: string): Promise<string[]> {
    const { data: partido } = await admin.from('partidos').select('evento_id').eq('competicion_id', competicionId).eq('external_id', externalId).single()
    const { data } = await admin.rpc('canchas_ocupadas_evento', { p_evento_id: partido!.evento_id })
    return ((data as string[] | null) ?? []).sort()
  }

  it('un local cuyo lugar casa con un pabellón del club lo ocupa completo; un visitante o un lugar ajeno, nada', async () => {
    const { canchaIds, nombre, pabellonId } = await crearPabellonDelClub()
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const local = `l-${randomUUID()}`
    const visitante = `v-${randomUUID()}`
    const ajeno = `a-${randomUUID()}`
    const fixtures = [
      fixtureConLugar(local, true, `${nombre.toUpperCase()}, Calle ${pabellonId}`),
      fixtureConLugar(visitante, false, `${nombre}, Calle ${pabellonId}`),
      fixtureConLugar(ajeno, true, 'Pabellón de otro club, Calle Lejana 7'),
    ]

    const resultado = await accionComo('admin', () => new CompetitionService(new ProveedorPrueba({ fixtures })).sincronizarCompeticion(competicionId))
    expect(resultado).toEqual({ ok: true })

    expect(await ocupadasDe(competicionId, local)).toEqual([...canchaIds].sort())
    expect(await ocupadasDe(competicionId, visitante)).toEqual([])
    expect(await ocupadasDe(competicionId, ajeno)).toEqual([])
  })

  it('una nueva sincronización reprocesa los ya cargados y no pisa la elección manual de canchas', async () => {
    const { canchaIds, nombre } = await crearPabellonDelClub()
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
    const externalId = `r-${randomUUID()}`
    const sincronizar = (lugar: string | null) =>
      accionComo('admin', () =>
        new CompetitionService(new ProveedorPrueba({ fixtures: [fixtureConLugar(externalId, true, lugar)] })).sincronizarCompeticion(competicionId)
      )

    // Cargado sin que el lugar case todavía.
    expect(await sincronizar(null)).toEqual({ ok: true })
    expect(await ocupadasDe(competicionId, externalId)).toEqual([])

    // El proveedor ya informa del lugar: lo ocupa completo.
    expect(await sincronizar(nombre)).toEqual({ ok: true })
    expect(await ocupadasDe(competicionId, externalId)).toEqual([...canchaIds].sort())

    // El administrador elige solo una cancha: otra sincronización no la cambia.
    const { data: partido } = await admin.from('partidos').select('id, evento_id').eq('competicion_id', competicionId).eq('external_id', externalId).single()
    await admin.from('eventos').update({ cancha_id: canchaIds[0], pabellon_id: null }).eq('id', partido!.evento_id)
    await admin.from('partidos').update({ canchas_manual: true }).eq('id', partido!.id)
    expect(await sincronizar(nombre)).toEqual({ ok: true })
    expect(await ocupadasDe(competicionId, externalId)).toEqual([canchaIds[0]])
  })
})

describe('CompetitionService.sincronizarCompeticion — actas (feature #860)', () => {
  class ProveedorConActas extends ProveedorPrueba {
    readonly pedidas: string[] = []
    constructor(
      opciones: ConstructorParameters<typeof ProveedorPrueba>[0],
      private readonly actas: Record<string, string | null | Error>
    ) {
      super(opciones)
    }

    async obtenerActa(externalId: string): Promise<string | null> {
      this.pedidas.push(externalId)
      const acta = this.actas[externalId] ?? null
      if (acta instanceof Error) throw acta
      return acta
    }
  }

  function fixture(externalId: string): FixtureDTO {
    return { externalId, rival: 'Rival', fechaHoraISO: '2026-10-11T18:00:00+02:00', esLocal: true, jornada: '1', lugar: null, clubIdExterno: null, rivalClubIdExterno: null }
  }

  // Cambia «Ofrece acta» del proveedor de prueba y lo deja como estaba.
  async function conOfreceActa(valor: boolean, prueba: (proveedorId: string) => Promise<void>) {
    const proveedorId = await obtenerProveedorManualId()
    const { data: previo } = await admin.from('proveedores_competicion').select('ofrece_acta').eq('id', proveedorId).single()
    await admin.from('proveedores_competicion').update({ ofrece_acta: valor }).eq('id', proveedorId)
    try {
      await prueba(proveedorId)
    } finally {
      await admin.from('proveedores_competicion').update({ ofrece_acta: previo!.ofrece_acta }).eq('id', proveedorId)
    }
  }

  async function actaDe(competicionId: string, externalId: string) {
    const { data } = await admin.from('partidos').select('acta_url').eq('competicion_id', competicionId).eq('external_id', externalId).single()
    return data!.acta_url as string | null
  }

  it('guarda el acta de los partidos finalizados, sin repetir la petición ni fallar si una falla', async () => {
    await conOfreceActa(true, async (proveedorId) => {
      const equipoId = await crearEquipoDePrueba()
      const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
      const ok = `ok-${randomUUID()}`
      const falla = `falla-${randomUUID()}`
      const pendiente = `pend-${randomUUID()}`
      const irregular = `irr-${randomUUID()}`
      const proveedor = new ProveedorConActas(
        {
          fixtures: [ok, falla, pendiente, irregular].map(fixture),
          resultados: [
            { externalId: ok, estado: 'finalizado', setsFavor: 3, setsContra: 0 },
            { externalId: falla, estado: 'finalizado', setsFavor: 3, setsContra: 1 },
            { externalId: pendiente, estado: 'confirmado' },
            { externalId: irregular, estado: 'finalizado', setsFavor: 0, setsContra: 0 },
          ],
        },
        { [ok]: 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=1', [falla]: new Error('FMVB caído'), [irregular]: 'https://x.example/a' }
      )
      const sincronizar = () => accionComo('admin', () => new CompetitionService(proveedor).sincronizarCompeticion(competicionId))

      expect(await sincronizar()).toEqual({ ok: true })
      expect(await actaDe(competicionId, ok)).toBe('https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=1')
      expect(await actaDe(competicionId, falla)).toBeNull()
      expect(await actaDe(competicionId, pendiente)).toBeNull()
      expect(await actaDe(competicionId, irregular)).toBeNull()
      expect([...proveedor.pedidas].sort()).toEqual([falla, ok].sort())

      // Segunda sincronización: solo vuelve a pedir la que falló.
      proveedor.pedidas.length = 0
      expect(await sincronizar()).toEqual({ ok: true })
      expect(proveedor.pedidas).toEqual([falla])
    })
  })

  it('si el organizador no ofrece acta, no la pide ni la guarda', async () => {
    await conOfreceActa(false, async (proveedorId) => {
      const equipoId = await crearEquipoDePrueba()
      const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
      const externalId = `x-${randomUUID()}`
      const proveedor = new ProveedorConActas(
        { fixtures: [fixture(externalId)], resultados: [{ externalId, estado: 'finalizado', setsFavor: 3, setsContra: 0 }] },
        { [externalId]: 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=1' }
      )

      expect(await accionComo('admin', () => new CompetitionService(proveedor).sincronizarCompeticion(competicionId))).toEqual({ ok: true })
      expect(proveedor.pedidas).toEqual([])
      expect(await actaDe(competicionId, externalId)).toBeNull()
    })
  })

  it('si el partido pasa a acta irregular, quita el acta guardada', async () => {
    await conOfreceActa(true, async (proveedorId) => {
      const equipoId = await crearEquipoDePrueba()
      const competicionId = await crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
      const externalId = `x-${randomUUID()}`
      const actas = { [externalId]: 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=1' }
      const sincronizar = (setsFavor: number, setsContra: number) =>
        accionComo('admin', () =>
          new CompetitionService(
            new ProveedorConActas({ fixtures: [fixture(externalId)], resultados: [{ externalId, estado: 'finalizado', setsFavor, setsContra }] }, actas)
          ).sincronizarCompeticion(competicionId)
        )

      await sincronizar(3, 0)
      expect(await actaDe(competicionId, externalId)).not.toBeNull()
      await sincronizar(1, 2)
      expect(await actaDe(competicionId, externalId)).toBeNull()
    })
  })
})

describe('CompetitionService.sincronizarCompeticion — partidos de la competición (feature #868)', () => {
  class ProveedorConPartidos extends ProveedorPrueba {
    constructor(opciones: ConstructorParameters<typeof ProveedorPrueba>[0], private readonly partidos: PartidoCompeticionDTO[]) {
      super(opciones)
    }

    async getCompetitionMatches(): Promise<PartidoCompeticionDTO[]> {
      return this.partidos
    }
  }

  function partido(externalId: string, extra: Partial<PartidoCompeticionDTO> = {}): PartidoCompeticionDTO {
    return {
      externalId,
      jornada: '5',
      fechaHoraISO: '2026-10-11T18:00:00+02:00',
      fechaPorConfirmar: false,
      localNombre: 'Local',
      localClubIdExterno: '1',
      visitanteNombre: 'Visitante',
      visitanteClubIdExterno: '2',
      estado: 'confirmado',
      ...extra,
    }
  }

  async function guardados(competicionId: string) {
    const { data } = await admin
      .from('partidos_competicion')
      .select('external_id, jornada, estado, sets_local, sets_visitante, detalle_sets, local_club_id_externo')
      .eq('competicion_id', competicionId)
      .order('external_id')
    return data ?? []
  }

  async function nuevaCompeticion() {
    const equipoId = await crearEquipoDePrueba()
    const proveedorId = await obtenerProveedorManualId()
    return crearCompeticionDePrueba(equipoId, proveedorId, `comp-${randomUUID()}`, '2025-2026')
  }

  const sincronizar = (competicionId: string, proveedor: CompetitionProvider) =>
    accionComo('admin', () => new CompetitionService(proveedor).sincronizarCompeticion(competicionId))

  it('guarda todos los partidos del grupo, también los ajenos, y en la siguiente sincronización actualiza sin duplicar ni conservar los que ya no existen', async () => {
    const competicionId = await nuevaCompeticion()
    const a = `a-${randomUUID()}`
    const b = `b-${randomUUID()}`
    const c = `c-${randomUUID()}`

    expect(await sincronizar(competicionId, new ProveedorConPartidos({}, [partido(a), partido(b)]))).toEqual({ ok: true })
    expect((await guardados(competicionId)).map((f) => [f.external_id, f.estado, f.sets_local])).toEqual(
      [[a, 'confirmado', null], [b, 'confirmado', null]].sort(([x], [y]) => String(x).localeCompare(String(y)))
    )

    // El organizador publica el resultado de `a` y sustituye `b` por `c`.
    const detalle = [{ local: 25, visitante: 20 }, { local: 25, visitante: 22 }, { local: 25, visitante: 10 }]
    await sincronizar(
      competicionId,
      new ProveedorConPartidos({}, [partido(a, { estado: 'finalizado', setsLocal: 3, setsVisitante: 0, detalleSets: detalle }), partido(c)])
    )

    const filas = await guardados(competicionId)
    expect(filas.map((f) => f.external_id).sort()).toEqual([a, c].sort())
    expect(filas.find((f) => f.external_id === a)).toMatchObject({ estado: 'finalizado', sets_local: 3, sets_visitante: 0, detalle_sets: detalle })
  })

  it('un finalizado sin ganador (acta irregular) se guarda como confirmado y sin marcador', async () => {
    const competicionId = await nuevaCompeticion()
    const a = `a-${randomUUID()}`
    await sincronizar(
      competicionId,
      new ProveedorConPartidos({}, [partido(a, { estado: 'finalizado', setsLocal: 0, setsVisitante: 0, detalleSets: [{ local: 0, visitante: 0 }] })])
    )
    expect((await guardados(competicionId))[0]).toMatchObject({ estado: 'confirmado', sets_local: null, sets_visitante: null, detalle_sets: null })
  })

  it('una respuesta vacía (probable fallo transitorio) no borra lo ya guardado', async () => {
    const competicionId = await nuevaCompeticion()
    await sincronizar(competicionId, new ProveedorConPartidos({}, [partido(`a-${randomUUID()}`)]))
    await sincronizar(competicionId, new ProveedorConPartidos({}, []))
    expect(await guardados(competicionId)).toHaveLength(1)
  })

  it('un proveedor sin getCompetitionMatches (Manual, CSV) no guarda nada', async () => {
    const competicionId = await nuevaCompeticion()
    expect(await sincronizar(competicionId, new ProveedorPrueba({}))).toEqual({ ok: true })
    expect(await guardados(competicionId)).toEqual([])
  })
})
