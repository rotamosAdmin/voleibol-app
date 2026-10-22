import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enlaceActaFMVB, FMVBAdapter, obtenerEscudoFMVB, obtenerPabellonesClubFMVB, temporadaFMVBActual } from '@/lib/competiciones/proveedores/FMVBAdapter'
import type { ContextoOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'

// Issue #360: FMVBAdapter es el primer CompetitionProvider que habla con una
// API real de terceros. Los payloads mockeados aquí son formas reducidas de
// las respuestas reales de intranet.fmvoley.com, capturadas a mano contra
// los endpoints documentados en la issue (ver comentario de cabecera del
// propio adaptador) — no hay fixtures grabadas en disco, se listan inline.
const URL_BASE = 'https://intranet.fmvoley.com/api/'
const CLUB_ID = '21'

// Feature #751: el id del club llega en el contexto de la temporada, no en
// una variable de entorno.
const CONTEXTO: ContextoOrganizador = {
  temporada: { id: 'temporada-prueba', nombre: '2026/2027' },
  proveedorNombre: 'FMVB',
  configuracion: { clubId: CLUB_ID },
}

function mockFetchConRespuestas(respuestas: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const urlObj = new URL(url.toString())
    const clave = urlObj.pathname.replace(/^\/api\//, '') + urlObj.search
    const cuerpo = respuestas[clave]
    if (cuerpo === undefined) {
      throw new Error(`Mock de fetch sin respuesta configurada para: ${clave}`)
    }
    return new Response(JSON.stringify({ content: cuerpo, Error: { Message: null, HasError: false } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  process.env.FMVB_API_BASE_URL = URL_BASE
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.FMVB_API_BASE_URL
})

describe('FMVBAdapter: configuración', () => {
  it('lanza un error claro si falta FMVB_API_BASE_URL', async () => {
    delete process.env.FMVB_API_BASE_URL
    const adapter = new FMVBAdapter(CONTEXTO)
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow('FMVB_API_BASE_URL')
  })

  it('sin el id del club en la temporada, pide configurarlo en Temporadas sin mencionar variables de entorno', async () => {
    const adapter = new FMVBAdapter({ ...CONTEXTO, configuracion: {} })
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow(
      'Configura «Id del club en FMVB» para la temporada 2026/2027 en Temporadas › Organizadores.'
    )
  })

  it('con FMVB sin habilitar en la temporada, pide habilitarlo', async () => {
    const adapter = new FMVBAdapter({ ...CONTEXTO, configuracion: null })
    await expect(adapter.getFixtures({ externalId: '1', temporadaExterna: '2026-2027' })).rejects.toThrow(
      'FMVB no está habilitado como organizador de la temporada 2026/2027'
    )
  })

  it('sin contexto, los métodos que piden el id del club lanzan', async () => {
    const adapter = new FMVBAdapter()
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow('Falta la temporada')
  })
})

describe('temporadaFMVBActual', () => {
  it('agosto en adelante pertenece a la temporada que empieza ese año', () => {
    expect(temporadaFMVBActual(new Date('2026-09-22T12:00:00Z'))).toBe('2026-2027')
  })

  it('antes de agosto pertenece a la temporada que empezó el año anterior', () => {
    expect(temporadaFMVBActual(new Date('2027-03-01T12:00:00Z'))).toBe('2026-2027')
  })
})

describe('FMVBAdapter: errores de la API', () => {
  it('un HTTP que no es 2xx lanza con el nombre de la federación y la ruta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    await expect(new FMVBAdapter(CONTEXTO).listarTiposCatalogo()).rejects.toThrow('FMVB respondió 503 en competiciones/getTiposCompeticion')
  })

  it('un Error.HasError en el cuerpo lanza con el mensaje de la federación', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ content: null, Error: { HasError: true, Message: 'grupo roto' } }), { status: 200 }))
    )
    await expect(new FMVBAdapter(CONTEXTO).listarTiposCatalogo()).rejects.toThrow(
      'FMVB devolvió un error en competiciones/getTiposCompeticion: grupo roto'
    )
  })
})

describe('FMVBAdapter.listCompetitions', () => {
  it('devuelve un catálogo con un elemento por grupo único de los equipos del club, ignorando el parámetro de temporada', async () => {
    mockFetchConRespuestas({
      'equipos/getEquiposByClubDeVoley?clubId=21': [
        { id: 51754, grupoId: 33915 },
        { id: 51997, grupoId: 33995 },
      ],
      'competiciones/getDatosGrupoCompeticion?grupoId=33915': {
        id: 33915,
        nombre: 'Unico',
        fase: 'Fase Regular',
        division: '1ª DIVISIÓN AUT. PREFERENTE',
        competicion: 'INFANTIL FEMENINO',
        tipoCompeticion: 'Federadas',
      },
      'competiciones/getDatosGrupoCompeticion?grupoId=33995': {
        id: 33995,
        nombre: 'P4',
        fase: '1/8',
        division: 'ÚNICA',
        competicion: 'Copa Federación Masculina',
        tipoCompeticion: 'Copa Federación',
      },
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const catalogo = await adapter.listCompetitions('2099-2100')

    expect(catalogo).toEqual(
      expect.arrayContaining([
        {
          externalId: '33915',
          temporadaExterna: temporadaFMVBActual(),
          categoria: 'infantil',
          genero: 'femenino',
          division: '1ª DIVISIÓN AUT. PREFERENTE',
          grupo: 'Unico',
          tipoCompeticion: 'Federadas',
        },
        {
          externalId: '33995',
          temporadaExterna: temporadaFMVBActual(),
          categoria: null, // "Copa Federación Masculina" no es una categoría de CATEGORIAS
          genero: 'masculino',
          division: 'ÚNICA',
          grupo: 'P4',
          tipoCompeticion: 'Copa Federación',
        },
      ])
    )
    expect(catalogo).toHaveLength(2)
  })
})

// Issue #524: búsqueda directa de un grupo por id, vía de escape cuando
// getEquiposByClubDeVoley no lo trae en listCompetitions().
describe('FMVBAdapter.buscarPorId', () => {
  it('devuelve la competición si el grupoId existe', async () => {
    mockFetchConRespuestas({
      'competiciones/getDatosGrupoCompeticion?grupoId=33969': {
        id: 33969,
        nombre: 'UNICO',
        fase: 'Fase Regular',
        division: '1ª DIVISIÓN AUT. PREFERENTE',
        competicion: 'SENIOR MASCULINO',
        tipoCompeticion: 'Federadas',
      },
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const competicion = await adapter.buscarPorId('33969')

    expect(competicion).toEqual({
      externalId: '33969',
      temporadaExterna: temporadaFMVBActual(),
      categoria: 'senior',
      genero: 'masculino',
      division: '1ª DIVISIÓN AUT. PREFERENTE',
      grupo: 'UNICO',
      tipoCompeticion: 'Federadas',
    })
  })

  // Comprobado contra la API real: un grupoId inexistente responde 200 con
  // "nombre"/"competicion"/etc. a null (sin marcar Error.HasError), no 404.
  it('devuelve null si el grupoId no existe (FMVB responde con los campos a null)', async () => {
    mockFetchConRespuestas({
      'competiciones/getDatosGrupoCompeticion?grupoId=999999999': {
        id: 0,
        nombre: null,
        fase: null,
        division: null,
        competicion: null,
        tipoCompeticion: null,
      },
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const competicion = await adapter.buscarPorId('999999999')

    expect(competicion).toBeNull()
  })
})

// Issue #524: exploración en cascada del catálogo completo de la federación
// (Tipo → Competición → División → Fase → Grupo), mismos 4 endpoints y
// nombres de parámetro que el propio selector público de
// fmvoley.com/clasificaciones-y-resultados — payloads capturados contra la
// API real (tipoCompeticionId=1 "Federadas" → competicionId=24679 "SENIOR
// MASCULINO" → competicionTemporadaId=23529 "1ª DIVISIÓN AUT. PREFERENTE" →
// faseId=14937 "Fase Regular" → grupoId=33969 "UNICO", el mismo grupo de
// ejemplo de la issue original).
describe('FMVBAdapter — exploración en cascada del catálogo (issue #524)', () => {
  it('listarTiposCatalogo devuelve {id, nombre} de cada tipo', async () => {
    mockFetchConRespuestas({
      'competiciones/getTiposCompeticion': [
        { id: '1', nombre: 'Federadas', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' },
        { id: '19', nombre: 'Copa CAM', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const tipos = await adapter.listarTiposCatalogo!()

    expect(tipos).toEqual([
      { id: '1', nombre: 'Federadas' },
      { id: '19', nombre: 'Copa CAM' },
    ])
  })

  it('listarCompeticionesDeTipo devuelve {id, nombre} a partir de nombre_comp', async () => {
    mockFetchConRespuestas({
      'competiciones/getCompeticiones?tipoCompeticionId=1': [
        { id: '24679', nombre_comp: 'SENIOR MASCULINO', categoria_sexo: 'SENIOR M', categoria: 'SENIOR', sexo: 'M' },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const competiciones = await adapter.listarCompeticionesDeTipo!('1')

    expect(competiciones).toEqual([{ id: '24679', nombre: 'SENIOR MASCULINO' }])
  })

  it('listarDivisionesDeCompeticion devuelve {id, nombre} desde getCompeticionesTemporada', async () => {
    mockFetchConRespuestas({
      'competiciones/getCompeticionesTemporada?competicionId=24679': [{ id: '23529', nombre: '1ª DIVISIÓN AUT. PREFERENTE' }],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const divisiones = await adapter.listarDivisionesDeCompeticion!('24679')

    expect(divisiones).toEqual([{ id: '23529', nombre: '1ª DIVISIÓN AUT. PREFERENTE' }])
  })

  it('listarFasesDeDivision devuelve {id, nombre} desde getFasesCompeticion', async () => {
    mockFetchConRespuestas({
      'competiciones/getFasesCompeticion?competicionTemporadaId=23529': [
        { id: '14937', nombre: 'Fase Regular' },
        { id: '14938', nombre: 'Play Off Permanencia' },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const fases = await adapter.listarFasesDeDivision!('23529')

    expect(fases).toEqual([
      { id: '14937', nombre: 'Fase Regular' },
      { id: '14938', nombre: 'Play Off Permanencia' },
    ])
  })

  it('listarGruposDeFase devuelve {id, nombre} desde getGruposCompeticion', async () => {
    mockFetchConRespuestas({
      'competiciones/getGruposCompeticion?faseId=14937': [{ id: '33969', nombre: 'UNICO' }],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const grupos = await adapter.listarGruposDeFase!('14937')

    expect(grupos).toEqual([{ id: '33969', nombre: 'UNICO' }])
  })
})

describe('FMVBAdapter.getFixtures', () => {
  it('filtra los partidos del club propio, marca los sin programar como fecha por confirmar y traduce local/visitante', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=33915': [{ id: 40506, fecha: '04/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=40506': [
        {
          id: 57009,
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'JOSE HIERRO, POLIDEPORTIVO',
          direccion: 'AV JOSE HIERRO 86',
          equipo_local: 'A. D. VOLEIBOL RIVAS VERDE',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: false,
        },
        {
          // Feature #634: de local el pabellón del feed también se guarda.
          id: 57010,
          fecha: '10/10/2026',
          hora: '18:00',
          pabellon: 'PABELLON KIKE BLANCO',
          direccion: 'C/ RIO GUADARRAMA 2',
          equipo_local: 'CV COLLADO VILLALBA  A',
          equipo_visitante: 'CUV ALCORCÓN AZUL',
          clubLocalId: '21',
          clubVisitanteId: '22',
          finalizado: false,
        },
        {
          // Partido ajeno al club (ni local ni visitante): debe filtrarse.
          id: 57004,
          fecha: '03/10/2026',
          hora: '12:00',
          pabellon: 'EMILIA PARDO BAZAN, PABELLON',
          direccion: 'AV PORTUGAL, S/N',
          equipo_local: 'CVLEGANES.COM A A',
          equipo_visitante: 'CUV ALCORCÓN AZUL',
          clubLocalId: '27',
          clubVisitanteId: '22',
          finalizado: false,
        },
        {
          // Feature #689: partido del club propio sin hora/pabellón publicado
          // todavía — se carga con la fecha de la jornada, por confirmar.
          id: 57099,
          fecha: '04/10/2026',
          hora: '0:00',
          pabellon: '',
          direccion: '',
          equipo_local: 'CV COLLADO VILLALBA  A',
          equipo_visitante: 'OTRO EQUIPO',
          clubLocalId: '21',
          clubVisitanteId: '99',
          finalizado: false,
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const fixtures = await adapter.getFixtures({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(fixtures).toEqual([
      {
        externalId: '57009',
        rival: 'A. D. VOLEIBOL RIVAS VERDE',
        fechaHoraISO: expect.stringContaining('2026-10-03T09:30:00'),
        esLocal: false,
        jornada: '1',
        lugar: 'JOSE HIERRO, POLIDEPORTIVO, AV JOSE HIERRO 86',
        clubIdExterno: '21',
        rivalClubIdExterno: '30',
        fechaPorConfirmar: false,
      },
      {
        externalId: '57010',
        rival: 'CUV ALCORCÓN AZUL',
        fechaHoraISO: expect.stringContaining('2026-10-10T18:00:00'),
        esLocal: true,
        jornada: '1',
        lugar: 'PABELLON KIKE BLANCO, C/ RIO GUADARRAMA 2',
        clubIdExterno: '21',
        rivalClubIdExterno: '22',
        fechaPorConfirmar: false,
      },
      {
        externalId: '57099',
        rival: 'OTRO EQUIPO',
        fechaHoraISO: expect.stringContaining('2026-10-04T00:00:00'),
        esLocal: true,
        jornada: '1',
        lugar: null,
        clubIdExterno: '21',
        rivalClubIdExterno: '99',
        fechaPorConfirmar: true,
      },
    ])
  })
})

describe('FMVBAdapter.getResults', () => {
  // Issue #391: FMVB no expone un campo de estado directo — se deriva de
  // "hora"/"finalizado"/"esAplazado", con "hora" a las 00:00 (sin programar
  // todavía) por delante de los otros dos campos.
  it('mapea el estado de cada partido del club propio según hora/finalizado/esAplazado', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=33915': [{ id: 40506, fecha: '04/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=40506': [
        {
          id: 57001, // confirmado: hora publicada, no finalizado, no aplazado
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'RIVAL',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: false,
          esAplazado: false,
        },
        {
          id: 57002, // finalizado, visitante: sets_favor/sets_contra se leen de sets_visitante/sets_local
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'RIVAL',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: true,
          esAplazado: false,
          sets_local: '1',
          sets_visitante: '3',
        },
        {
          id: 57003, // aplazado
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'RIVAL',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: false,
          esAplazado: true,
        },
        {
          id: 57004, // pendiente_programacion: hora 00:00 prevalece aunque finalizado/esAplazado sean false
          fecha: '04/10/2026',
          hora: '0:00',
          pabellon: '',
          direccion: '',
          equipo_local: 'CV COLLADO VILLALBA  A',
          equipo_visitante: 'OTRO EQUIPO',
          clubLocalId: '21',
          clubVisitanteId: '99',
          finalizado: false,
          esAplazado: false,
        },
        {
          // Partido ajeno al club (ni local ni visitante): debe filtrarse.
          id: 57005,
          fecha: '03/10/2026',
          hora: '12:00',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'CVLEGANES.COM A A',
          equipo_visitante: 'CUV ALCORCÓN AZUL',
          clubLocalId: '27',
          clubVisitanteId: '22',
          finalizado: false,
          esAplazado: false,
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const resultados = await adapter.getResults({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(resultados).toEqual([
      { externalId: '57001', estado: 'confirmado' },
      { externalId: '57002', estado: 'finalizado', setsFavor: 3, setsContra: 1 },
      { externalId: '57003', estado: 'aplazado' },
      { externalId: '57004', estado: 'pendiente_programacion' },
    ])
  })

  it('un partido finalizado local lee sets_favor/sets_contra de sets_local/sets_visitante (sin invertir)', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=33915': [{ id: 40506, fecha: '04/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=40506': [
        {
          id: 57006,
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'CV COLLADO VILLALBA  A',
          equipo_visitante: 'RIVAL',
          clubLocalId: '21',
          clubVisitanteId: '30',
          finalizado: true,
          esAplazado: false,
          sets_local: '3',
          sets_visitante: '0',
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const resultados = await adapter.getResults({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(resultados).toEqual([{ externalId: '57006', estado: 'finalizado', setsFavor: 3, setsContra: 0 }])
  })

  // Issue #488: desglose de puntos por set, misma perspectiva "favor/contra"
  // que sets_favor/sets_contra — normalizado aunque el club propio sea el
  // visitante, y descartando un quinto set "0"-"0" (partido decidido en 4).
  it('mapea detalleSets desde puntos_local_juego_1..5/puntos_visitante_juego_1..5, invirtiendo si el club propio es visitante', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=33915': [{ id: 40506, fecha: '04/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=40506': [
        {
          id: 57007,
          fecha: '03/10/2026',
          hora: '9:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'RIVAL',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: true,
          esAplazado: false,
          sets_local: '1',
          sets_visitante: '3',
          puntos_local_juego_1: '20',
          puntos_visitante_juego_1: '25',
          puntos_local_juego_2: '25',
          puntos_visitante_juego_2: '17',
          puntos_local_juego_3: '18',
          puntos_visitante_juego_3: '25',
          puntos_local_juego_4: '25',
          puntos_visitante_juego_4: '23',
          puntos_local_juego_5: '0',
          puntos_visitante_juego_5: '0',
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const resultados = await adapter.getResults({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(resultados).toEqual([
      {
        externalId: '57007',
        estado: 'finalizado',
        setsFavor: 3,
        setsContra: 1,
        detalleSets: [
          { favor: 25, contra: 20 },
          { favor: 17, contra: 25 },
          { favor: 25, contra: 18 },
          { favor: 23, contra: 25 },
        ],
      },
    ])
  })
})

describe('FMVBAdapter.getStandings', () => {
  // Feature #742: también el desglose de la clasificación completa; sin
  // empatados, no_presentados ni sanciones.
  it('convierte los campos numéricos de texto a number', async () => {
    mockFetchConRespuestas({
      'competiciones/getClasificacionGrupo?grupoId=33915': [
        {
          nombre: 'CV COLLADO VILLALBA  A ',
          posicion: '2',
          puntos: '15',
          jugados: '6',
          ganados: '5',
          ganados3: '4',
          ganados2: '1',
          perdidos: '1',
          perdidos1: '0',
          perdidos0: '1',
          empatados: '0',
          no_presentados: '0',
          sets_a_favor: '16',
          sets_en_contra: '6',
          puntos_a_favor: '520',
          puntos_en_contra: '431',
          sanciones: '0',
          club_Id: '21',
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const clasificacion = await adapter.getStandings({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(clasificacion).toEqual([
      {
        equipoNombre: 'CV COLLADO VILLALBA  A',
        posicion: 2,
        puntos: 15,
        partidosJugados: 6,
        partidosGanados: 5,
        partidosPerdidos: 1,
        partidosGanados3: 4,
        partidosGanados2: 1,
        partidosPerdidos1: 0,
        partidosPerdidos0: 1,
        setsFavor: 16,
        setsContra: 6,
        puntosFavor: 520,
        puntosContra: 431,
        clubIdExterno: '21',
        esEquipoPropio: true,
      },
    ])
  })

  // Issue #477: identificar el equipo propio comparando ids de club (como
  // ya hace esLocal en getFixtures), no comparando equipoNombre — evita el
  // fallo de siempre ante cualquier variación de formato del nombre.
  it('marca esEquipoPropio solo en la fila cuyo club_Id coincide con el id del club de la temporada', async () => {
    mockFetchConRespuestas({
      'competiciones/getClasificacionGrupo?grupoId=33915': [
        { nombre: 'RIVAL A', posicion: '1', puntos: '18', jugados: '6', ganados: '6', perdidos: '0', club_Id: '30' },
        {
          nombre: 'CV COLLADO VILLALBA  A',
          posicion: '2',
          puntos: '15',
          jugados: '6',
          ganados: '5',
          perdidos: '1',
          club_Id: '21',
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const clasificacion = await adapter.getStandings({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(clasificacion.map((f) => ({ equipoNombre: f.equipoNombre, clubIdExterno: f.clubIdExterno, esEquipoPropio: f.esEquipoPropio }))).toEqual([
      { equipoNombre: 'RIVAL A', clubIdExterno: '30', esEquipoPropio: false },
      { equipoNombre: 'CV COLLADO VILLALBA  A', clubIdExterno: '21', esEquipoPropio: true },
    ])
  })
})

describe('obtenerPabellonesClubFMVB', () => {
  it('devuelve los pabellones del club con la dirección en campos sueltos (issue #509)', async () => {
    mockFetchConRespuestas({
      'equipos/getPabellonesClub?clubId=21': [
        {
          id: 325,
          nombre: 'KIKE BLAS ECHEVARRIA, PABELLON MUNICIPAL',
          poblacion: 'COLLADO VILLALBA',
          direccion: 'FERIAL, S/N',
          codigo_postal: '28400',
          urlGoogleMaps: 'https://www.google.com/maps/search/?api=1&query=KIKE BLAS ECHEVARRIA, PABELLON MUNICIPAL FERIAL, S/N',
          latitud: null,
          longitud: null,
        },
      ],
    })

    const pabellones = await obtenerPabellonesClubFMVB(CONTEXTO)

    expect(pabellones).toEqual([
      {
        externalId: '325',
        nombre: 'KIKE BLAS ECHEVARRIA, PABELLON MUNICIPAL',
        direccion: 'FERIAL, S/N',
        poblacion: 'COLLADO VILLALBA',
        codigoPostal: '28400',
      },
    ])
  })

  it('sin el id del club en la temporada, pide configurarlo', async () => {
    await expect(obtenerPabellonesClubFMVB({ ...CONTEXTO, configuracion: {} })).rejects.toThrow('Configura «Id del club en FMVB»')
  })
})

describe('obtenerEscudoFMVB', () => {
  it('pide el escudo por id de club y devuelve cuerpo + content-type', async () => {
    const bytes = new Uint8Array([9, 9, 9])
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(url.toString()).toBe(`${URL_BASE}escudos/fotoEscudoClub?Id=21`)
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const escudo = await obtenerEscudoFMVB('21')

    expect(escudo).not.toBeNull()
    expect(escudo!.contentType).toBe('image/jpeg')
    expect(new Uint8Array(escudo!.cuerpo)).toEqual(bytes)
  })

  it('devuelve null si FMVB responde con error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    const escudo = await obtenerEscudoFMVB('id-inexistente')

    expect(escudo).toBeNull()
  })
})

// Feature #860: enlace al acta, de getPartido.imagenActa.
describe('FMVBAdapter.obtenerActa (feature #860)', () => {
  const ELECTRONICA = "<a href='https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=71339' target='_blank'>Ver Acta</a>"
  const IMAGEN =
    "<a href='https://intranet.fmvoley.com/api/ImagenActa/imagenActaPartido?Id=71332&width=0&height=0&rnd=79' target='_blank'>Ver Acta</a>"

  it('pide getPartido con el id del partido y devuelve el enlace de un acta electrónica', async () => {
    const fetchMock = mockFetchConRespuestas({ 'competiciones/getPartido?partidoId=71339': { id: 71339, imagenActa: ELECTRONICA } })
    const enlace = await new FMVBAdapter(CONTEXTO).obtenerActa('71339')
    expect(enlace).toBe('https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=71339')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('devuelve el enlace de un acta de imagen con sus parámetros', async () => {
    mockFetchConRespuestas({ 'competiciones/getPartido?partidoId=71332': { id: 71332, imagenActa: IMAGEN } })
    expect(await new FMVBAdapter(CONTEXTO).obtenerActa('71332')).toBe(
      'https://intranet.fmvoley.com/api/ImagenActa/imagenActaPartido?Id=71332&width=0&height=0&rnd=79'
    )
  })

  it('sin acta publicada devuelve null', async () => {
    mockFetchConRespuestas({ 'competiciones/getPartido?partidoId=1': { id: 1, imagenActa: '' } })
    expect(await new FMVBAdapter(CONTEXTO).obtenerActa('1')).toBeNull()
  })
})

describe('enlaceActaFMVB (feature #860)', () => {
  it('descarta lo que no es un enlace http(s) del servidor de la API', () => {
    expect(enlaceActaFMVB("<a href='javascript:alert(1)'>Ver Acta</a>", URL_BASE)).toBeNull()
    expect(enlaceActaFMVB("<a href='https://otro-sitio.example/acta?Id=1'>Ver Acta</a>", URL_BASE)).toBeNull()
    expect(enlaceActaFMVB('sin enlace', URL_BASE)).toBeNull()
    expect(enlaceActaFMVB(null, URL_BASE)).toBeNull()
  })

  it('resuelve un enlace relativo contra la API y entiende comillas dobles y &amp;', () => {
    expect(enlaceActaFMVB('<a href="/Public/ResumenPartido.aspx?Id=5&amp;x=1">Ver Acta</a>', URL_BASE)).toBe(
      'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=5&x=1'
    )
  })
})


describe('FMVBAdapter.getCompetitionMatches', () => {
  // Feature #868: todos los partidos del grupo, no solo los del club propio, con local y visitante tal cual.
  it('devuelve también los partidos ajenos, sin perspectiva propia y con los sets de cada equipo', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=33915': [{ id: 40506, fecha: '04/10/2026', numero: '3' }],
      'competiciones/getPartidosByJornada?jornadaId=40506': [
        {
          id: 1, // ajeno, finalizado 3-1 con parciales y un quinto set "0-0" sin jugar
          fecha: '03/10/2026',
          hora: '12:00',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'CVLEGANES.COM A A ',
          equipo_visitante: 'CUV ALCORCÓN AZUL',
          clubLocalId: '27',
          clubVisitanteId: '22',
          finalizado: true,
          esAplazado: false,
          sets_local: '3',
          sets_visitante: '1',
          puntos_local_juego_1: '25',
          puntos_visitante_juego_1: '15',
          puntos_local_juego_2: '20',
          puntos_visitante_juego_2: '25',
          puntos_local_juego_3: '25',
          puntos_visitante_juego_3: '23',
          puntos_local_juego_4: '25',
          puntos_visitante_juego_4: '10',
          puntos_local_juego_5: '0',
          puntos_visitante_juego_5: '0',
        },
        {
          id: 2, // nuestro, aún sin jugar
          fecha: '04/10/2026',
          hora: '10:00',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'RIVAL',
          equipo_visitante: 'CV COLLADO VILLALBA  A',
          clubLocalId: '30',
          clubVisitanteId: '21',
          finalizado: false,
          esAplazado: false,
        },
        {
          id: 3, // sin programar: hora 0:00
          fecha: '04/10/2026',
          hora: '0:00',
          pabellon: '',
          direccion: '',
          equipo_local: 'A',
          equipo_visitante: 'B',
          clubLocalId: '1',
          clubVisitanteId: '2',
          finalizado: false,
          esAplazado: false,
        },
      ],
    })

    const adapter = new FMVBAdapter(CONTEXTO)
    const partidos = await adapter.getCompetitionMatches({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(partidos).toHaveLength(3)
    expect(partidos[0]).toEqual({
      externalId: '1',
      jornada: '3',
      fechaHoraISO: expect.any(String),
      fechaPorConfirmar: false,
      localNombre: 'CVLEGANES.COM A A',
      localClubIdExterno: '27',
      visitanteNombre: 'CUV ALCORCÓN AZUL',
      visitanteClubIdExterno: '22',
      estado: 'finalizado',
      setsLocal: 3,
      setsVisitante: 1,
      detalleSets: [
        { local: 25, visitante: 15 },
        { local: 20, visitante: 25 },
        { local: 25, visitante: 23 },
        { local: 25, visitante: 10 },
      ],
    })
    // No finalizado: sin marcador.
    expect(partidos[1]).toMatchObject({ externalId: '2', estado: 'confirmado', localClubIdExterno: '30', visitanteClubIdExterno: '21' })
    expect(partidos[1]).not.toHaveProperty('setsLocal')
    expect(partidos[2]).toMatchObject({ externalId: '3', estado: 'pendiente_programacion', fechaPorConfirmar: true })
  })
})
