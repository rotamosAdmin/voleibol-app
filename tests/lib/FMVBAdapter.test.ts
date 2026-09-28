import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FMVBAdapter, obtenerEscudoFMVB, temporadaFMVBActual } from '@/lib/competiciones/proveedores/FMVBAdapter'

// Issue #360: FMVBAdapter es el primer CompetitionProvider que habla con una
// API real de terceros. Los payloads mockeados aquí son formas reducidas de
// las respuestas reales de intranet.fmvoley.com, capturadas a mano contra
// los endpoints documentados en la issue (ver comentario de cabecera del
// propio adaptador) — no hay fixtures grabadas en disco, se listan inline.
const URL_BASE = 'https://intranet.fmvoley.com/api/'
const CLUB_ID = '21'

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
  process.env.FMVB_CLUB_ID = CLUB_ID
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.FMVB_API_BASE_URL
  delete process.env.FMVB_CLUB_ID
})

describe('FMVBAdapter: configuración', () => {
  it('lanza un error claro si falta FMVB_API_BASE_URL', async () => {
    delete process.env.FMVB_API_BASE_URL
    const adapter = new FMVBAdapter()
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow('FMVB_API_BASE_URL')
  })

  it('lanza un error claro si falta FMVB_CLUB_ID', async () => {
    delete process.env.FMVB_CLUB_ID
    const adapter = new FMVBAdapter()
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow('FMVB_CLUB_ID')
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

    const adapter = new FMVBAdapter()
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

describe('FMVBAdapter.getFixtures', () => {
  it('filtra los partidos del club propio, omite los sin pabellón asignado y traduce local/visitante', async () => {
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
          // Partido del club propio pero sin hora/pabellón publicado todavía.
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

    const adapter = new FMVBAdapter()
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

    const adapter = new FMVBAdapter()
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

    const adapter = new FMVBAdapter()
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

    const adapter = new FMVBAdapter()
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
  it('convierte los campos numéricos de texto a number', async () => {
    mockFetchConRespuestas({
      'competiciones/getClasificacionGrupo?grupoId=33915': [
        {
          nombre: 'CV COLLADO VILLALBA  A ',
          posicion: '2',
          puntos: '15',
          jugados: '6',
          ganados: '5',
          perdidos: '1',
          club_Id: '21',
        },
      ],
    })

    const adapter = new FMVBAdapter()
    const clasificacion = await adapter.getStandings({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(clasificacion).toEqual([
      {
        equipoNombre: 'CV COLLADO VILLALBA  A',
        posicion: 2,
        puntos: 15,
        partidosJugados: 6,
        partidosGanados: 5,
        partidosPerdidos: 1,
        clubIdExterno: '21',
        esEquipoPropio: true,
      },
    ])
  })

  // Issue #477: identificar el equipo propio comparando ids de club (como
  // ya hace esLocal en getFixtures), no comparando equipoNombre — evita el
  // fallo de siempre ante cualquier variación de formato del nombre.
  it('marca esEquipoPropio solo en la fila cuyo club_Id coincide con FMVB_CLUB_ID', async () => {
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

    const adapter = new FMVBAdapter()
    const clasificacion = await adapter.getStandings({ externalId: '33915', temporadaExterna: '2026-2027' })

    expect(clasificacion.map((f) => ({ equipoNombre: f.equipoNombre, clubIdExterno: f.clubIdExterno, esEquipoPropio: f.esEquipoPropio }))).toEqual([
      { equipoNombre: 'RIVAL A', clubIdExterno: '30', esEquipoPropio: false },
      { equipoNombre: 'CV COLLADO VILLALBA  A', clubIdExterno: '21', esEquipoPropio: true },
    ])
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
