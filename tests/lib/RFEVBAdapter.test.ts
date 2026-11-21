import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RFEVBAdapter, obtenerEscudoRFEVB, obtenerPabellonesClubRFEVB, temporadaRFEVBActual } from '@/lib/competiciones/proveedores/RFEVBAdapter'
import type { ContextoOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'

// Issue #505: RFEVBAdapter es el segundo CompetitionProvider real, contra
// una API de terceros no versionada por nosotros. Los payloads mockeados
// aquí son formas reducidas de las respuestas reales de
// rfevb.fontventa.com, capturadas a mano contra los endpoints documentados
// en la issue (grupo 226 "SUPERLIGA FEMENINA 2 ÚNICA Liga Regular GRUPO C",
// club Collado Villalba id 9371) el 2026-09-29 — no hay fixtures grabadas en
// disco, se listan inline. Mismo patrón de test que FMVBAdapter.test.ts.
const URL_BASE = 'https://rfevb.fontventa.com/api/'
const CLUB_ID = '9371'
const GRUPOS_IDS = ['226', '87']

// Feature #751: id del club e ids de grupo llegan en el contexto de la
// temporada, no en variables de entorno.
const CONTEXTO: ContextoOrganizador = {
  temporada: { id: 'temporada-prueba', nombre: '2026/2027' },
  proveedorNombre: 'RFEVB',
  configuracion: { clubId: CLUB_ID, gruposIds: GRUPOS_IDS },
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

// Feature #720: la hora de un partido es la local del pabellón del club
// local, que se sabe por el código postal de sus pabellones.
function pabellonesEn(clubId: string, codigoPostal: string): Record<string, unknown> {
  return {
    [`equipos/getPabellonesClub?clubId=${clubId}`]: [
      { id: Number(clubId), nombre: 'PABELLÓN', poblacion: '', direccion: '', codigo_postal: codigoPostal },
    ],
  }
}

beforeEach(() => {
  process.env.RFEVB_API_BASE_URL = URL_BASE
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.RFEVB_API_BASE_URL
})

describe('RFEVBAdapter: configuración', () => {
  it('lanza un error claro si falta RFEVB_API_BASE_URL', async () => {
    delete process.env.RFEVB_API_BASE_URL
    const adapter = new RFEVBAdapter(CONTEXTO)
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow('RFEVB_API_BASE_URL')
  })

  it('sin ids de grupo en la temporada, pide configurarlos en Temporadas', async () => {
    const adapter = new RFEVBAdapter({ ...CONTEXTO, configuracion: { clubId: CLUB_ID, gruposIds: [] } })
    await expect(adapter.listCompetitions('2026-2027')).rejects.toThrow(
      'Configura «Ids de grupo» para la temporada 2026/2027 en Temporadas › Organizadores.'
    )
  })

  it('sin el id del club en la temporada, pide configurarlo', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [],
    })
    const adapter = new RFEVBAdapter({ ...CONTEXTO, configuracion: { gruposIds: GRUPOS_IDS } })
    await expect(adapter.getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })).rejects.toThrow(
      'Configura «Id del club en RFEVB» para la temporada 2026/2027'
    )
  })
})

describe('temporadaRFEVBActual', () => {
  it('agosto en adelante pertenece a la temporada que empieza ese año', () => {
    expect(temporadaRFEVBActual(new Date('2026-09-29T12:00:00Z'))).toBe('2026-2027')
  })

  it('antes de agosto pertenece a la temporada que empezó el año anterior', () => {
    expect(temporadaRFEVBActual(new Date('2027-03-01T12:00:00Z'))).toBe('2026-2027')
  })
})

describe('RFEVBAdapter: errores de la API', () => {
  it('un HTTP que no es 2xx lanza con el nombre de la federación y la ruta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    await expect(new RFEVBAdapter(CONTEXTO).listarTiposCatalogo()).rejects.toThrow('RFEVB respondió 503 en competiciones/getTiposCompeticion')
  })

  it('un Error.HasError en el cuerpo lanza con el mensaje de la federación', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ content: null, Error: { HasError: true, Message: 'grupo roto' } }), { status: 200 }))
    )
    await expect(new RFEVBAdapter(CONTEXTO).listarTiposCatalogo()).rejects.toThrow(
      'RFEVB devolvió un error en competiciones/getTiposCompeticion: grupo roto'
    )
  })
})

describe('RFEVBAdapter.listCompetitions', () => {
  it('devuelve un catálogo con un elemento por id de grupo de la temporada, ignorando el parámetro de temporada', async () => {
    mockFetchConRespuestas({
      'competiciones/getDatosGrupoCompeticion?grupoId=226': {
        id: 226,
        nombre: 'GRUPO C',
        fase: 'Liga Regular',
        division: 'ÚNICA',
        competicion: 'SUPERLIGA FEMENINA 2 ',
        tipoCompeticion: 'Competiciones Nacionales',
      },
      'competiciones/getDatosGrupoCompeticion?grupoId=87': {
        id: 87,
        nombre: 'GRUPO C',
        fase: 'Liga Regular',
        division: 'ÚNICA',
        competicion: 'SUPERLIGA MASCULINA 2',
        tipoCompeticion: 'Competiciones Nacionales',
      },
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const catalogo = await adapter.listCompetitions('2099-2100')

    expect(catalogo).toEqual(
      expect.arrayContaining([
        {
          externalId: '226',
          temporadaExterna: temporadaRFEVBActual(),
          categoria: 'superliga2',
          genero: 'femenino',
          division: 'ÚNICA',
          grupo: 'GRUPO C',
          tipoCompeticion: 'Competiciones Nacionales',
        },
        {
          externalId: '87',
          temporadaExterna: temporadaRFEVBActual(),
          categoria: 'superliga2',
          genero: 'masculino',
          division: 'ÚNICA',
          grupo: 'GRUPO C',
          tipoCompeticion: 'Competiciones Nacionales',
        },
      ])
    )
    expect(catalogo).toHaveLength(2)
  })
})

// Issue #524: búsqueda directa de un grupo por id, vía de escape cuando no
// está en los ids de grupo de la temporada — mismo criterio que FMVBAdapter.buscarPorId.
describe('RFEVBAdapter.buscarPorId', () => {
  it('devuelve la competición si el grupoId existe', async () => {
    mockFetchConRespuestas({
      'competiciones/getDatosGrupoCompeticion?grupoId=500': {
        id: 500,
        nombre: 'GRUPO A',
        fase: 'Liga Regular',
        division: 'ÚNICA',
        competicion: 'SUPERLIGA MASCULINA 2',
        tipoCompeticion: 'Competiciones Nacionales',
      },
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const competicion = await adapter.buscarPorId('500')

    expect(competicion).toEqual({
      externalId: '500',
      temporadaExterna: temporadaRFEVBActual(),
      categoria: 'superliga2',
      genero: 'masculino',
      division: 'ÚNICA',
      grupo: 'GRUPO A',
      tipoCompeticion: 'Competiciones Nacionales',
    })
  })

  it('devuelve null si el grupoId no existe (RFEVB responde con los campos a null)', async () => {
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

    const adapter = new RFEVBAdapter(CONTEXTO)
    const competicion = await adapter.buscarPorId('999999999')

    expect(competicion).toBeNull()
  })
})

// Issue #524: exploración en cascada del catálogo completo, mismo criterio
// que FMVBAdapter (mismo backend) — comprobado contra la API real hasta el
// nivel de división: tipoCompeticionId=3 "Competiciones Nacionales" →
// competicionId=11 "SUPERLIGA FEMENINA 2" → competicionTemporadaId=13
// "ÚNICA".
describe('RFEVBAdapter — exploración en cascada del catálogo (issue #524)', () => {
  it('listarTiposCatalogo devuelve {id, nombre} de cada tipo', async () => {
    mockFetchConRespuestas({
      'competiciones/getTiposCompeticion': [
        { id: '3', nombre: 'Competiciones Nacionales', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' },
      ],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const tipos = await adapter.listarTiposCatalogo!()

    expect(tipos).toEqual([{ id: '3', nombre: 'Competiciones Nacionales' }])
  })

  it('listarCompeticionesDeTipo devuelve {id, nombre} a partir de nombre_comp', async () => {
    mockFetchConRespuestas({
      'competiciones/getCompeticiones?tipoCompeticionId=3': [
        { id: '11', nombre_comp: 'SUPERLIGA FEMENINA 2 ', categoria_sexo: 'Senior F', categoria: 'Senior', sexo: 'F' },
      ],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const competiciones = await adapter.listarCompeticionesDeTipo!('3')

    expect(competiciones).toEqual([{ id: '11', nombre: 'SUPERLIGA FEMENINA 2' }])
  })

  it('listarDivisionesDeCompeticion devuelve {id, nombre} desde getCompeticionesTemporada', async () => {
    mockFetchConRespuestas({
      'competiciones/getCompeticionesTemporada?competicionId=11': [{ id: '13', nombre: 'ÚNICA' }],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const divisiones = await adapter.listarDivisionesDeCompeticion!('11')

    expect(divisiones).toEqual([{ id: '13', nombre: 'ÚNICA' }])
  })

  it('listarFasesDeDivision devuelve {id, nombre} desde getFasesCompeticion', async () => {
    mockFetchConRespuestas({
      'competiciones/getFasesCompeticion?competicionTemporadaId=13': [{ id: '900', nombre: 'Liga Regular' }],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const fases = await adapter.listarFasesDeDivision!('13')

    expect(fases).toEqual([{ id: '900', nombre: 'Liga Regular' }])
  })

  it('listarGruposDeFase devuelve {id, nombre} desde getGruposCompeticion', async () => {
    mockFetchConRespuestas({
      'competiciones/getGruposCompeticion?faseId=900': [{ id: '226', nombre: 'GRUPO C' }],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const grupos = await adapter.listarGruposDeFase!('900')

    expect(grupos).toEqual([{ id: '226', nombre: 'GRUPO C' }])
  })
})

describe('RFEVBAdapter.getFixtures', () => {
  it('filtra los partidos del club propio, marca los sin programar como fecha por confirmar y traduce local/visitante', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '03/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
        {
          id: 2006,
          fecha: '03/10/2026',
          hora: '19:45',
          pabellon: 'POL. MAJALASTABLAS',
          direccion: 'PASAJE DE SAN PASCUAL 4',
          equipo_local: 'COX CV COLLADO VILLALBA',
          equipo_visitante: 'MAIRENA VÓLEY CLUB',
          clubLocalId: '9371',
          clubVisitanteId: '9875',
          finalizado: false,
          esAplazado: false,
        },
        {
          // Partido ajeno al club (ni local ni visitante): debe filtrarse.
          id: 2004,
          fecha: '03/10/2026',
          hora: '17:30',
          pabellon: 'PABELLON MUNICIPAL LA ESTACION',
          direccion: 'POLIDEPORTIVO MUNICIPAL',
          equipo_local: 'CLÍNICA INMUV. DESCUBRE FUENTES',
          equipo_visitante: 'MADRID CHAMBERÍ',
          clubLocalId: '9848',
          clubVisitanteId: '9495',
          finalizado: false,
          esAplazado: false,
        },
        {
          // Feature #689: mismo criterio que FMVB para un partido sin programar.
          id: 2099,
          fecha: '04/10/2026',
          hora: '0:00',
          pabellon: '',
          direccion: '',
          equipo_local: 'MADRID CHAMBERÍ',
          equipo_visitante: 'COX CV COLLADO VILLALBA',
          clubLocalId: '9495',
          clubVisitanteId: '9371',
          finalizado: false,
          esAplazado: false,
        },
      ],
      ...pabellonesEn('9371', '28400'),
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const fixtures = await adapter.getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixtures).toEqual([
      {
        externalId: '2006',
        rival: 'MAIRENA VÓLEY CLUB',
        fechaHoraISO: '2026-10-03T19:45:00+02:00',
        esLocal: true,
        jornada: '1',
        // Feature #634: de local también se guarda el pabellón del feed.
        lugar: 'POL. MAJALASTABLAS, PASAJE DE SAN PASCUAL 4',
        clubIdExterno: '9371',
        rivalClubIdExterno: '9875',
        fechaPorConfirmar: false,
      },
      {
        externalId: '2099',
        rival: 'MADRID CHAMBERÍ',
        fechaHoraISO: expect.stringContaining('2026-10-04T00:00:00'),
        esLocal: false,
        jornada: '1',
        lugar: null,
        clubIdExterno: '9371',
        rivalClubIdExterno: '9495',
        fechaPorConfirmar: true,
      },
    ])
  })
})

describe('RFEVBAdapter: hora local del pabellón (feature #720)', () => {
  function partido(id: number, clubLocalId: string, clubVisitanteId: string, hora = '18:00') {
    return {
      id,
      fecha: '17/10/2026',
      hora,
      pabellon: 'PABELLÓN',
      direccion: '',
      equipo_local: `LOCAL ${clubLocalId}`,
      equipo_visitante: `VISITANTE ${clubVisitanteId}`,
      clubLocalId,
      clubVisitanteId,
      finalizado: false,
      esAplazado: false,
    }
  }

  it('un partido en casa de un club canario se interpreta en hora de Canarias; uno en la península, en la de Madrid', async () => {
    const fetchMock = mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
        partido(1, '500', CLUB_ID), // en Las Palmas
        partido(2, CLUB_ID, '600'), // en Collado Villalba
        partido(3, '700', CLUB_ID), // en Tenerife
      ],
      ...pabellonesEn('500', '35010'),
      ...pabellonesEn(CLUB_ID, '28400'),
      ...pabellonesEn('700', '38001'),
    })

    const fixtures = await new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixtures.map((f) => [f.externalId, f.fechaHoraISO])).toEqual([
      ['1', '2026-10-17T18:00:00+01:00'], // 17:00 UTC: las 19:00 en Madrid
      ['2', '2026-10-17T18:00:00+02:00'],
      ['3', '2026-10-17T18:00:00+01:00'],
    ])
    // Una consulta de pabellones por club local.
    expect(fetchMock.mock.calls.filter(([url]) => url.toString().includes('getPabellonesClub'))).toHaveLength(3)
  })

  // Desde nov-2026 la API añade a los locales canarios la hora de la península
  // («12:00 (13:00 en la Península)») y `horaCanarias`; antes, ese texto
  // rompía la sincronización entera de la competición.
  it('un partido con la hora de la península entre paréntesis se lee en hora de Canarias sin consultar pabellones', async () => {
    const fetchMock = mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
        { ...partido(1, '500', CLUB_ID, '12:00 (13:00 en la Península)'), horaCanarias: '12:00' },
        { ...partido(2, CLUB_ID, '600', '18:00'), horaCanarias: null },
      ],
      ...pabellonesEn(CLUB_ID, '28400'),
    })

    const fixtures = await new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixtures.map((f) => [f.externalId, f.fechaHoraISO, f.fechaPorConfirmar])).toEqual([
      ['1', '2026-10-17T12:00:00+01:00', false], // 12:00 en Canarias = 13:00 en Madrid
      ['2', '2026-10-17T18:00:00+02:00', false],
    ])
    expect(fetchMock.mock.calls.filter(([url]) => url.toString().includes('getPabellonesClub'))).toHaveLength(1)
  })

  it('un partido sin programar con la hora de la península entre paréntesis sigue marcado como fecha por confirmar', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [partido(1, '500', CLUB_ID, '0:00 (1:00 en la Península)')],
    })

    const [fixture] = await new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixture.fechaPorConfirmar).toBe(true)
  })

  it('una hora que no se puede leer da un error claro en vez de un timestamp inválido', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [partido(1, CLUB_ID, '600', 'por determinar')],
      ...pabellonesEn(CLUB_ID, '28400'),
    })

    await expect(new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })).rejects.toThrow(
      'Hora de partido no reconocida'
    )
  })

  it('si no se pueden leer los pabellones del local, hora de la península sin cortar la sincronización', async () => {
    const errorConsola = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [partido(1, '500', CLUB_ID)],
    })

    const fixtures = await new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixtures[0].fechaHoraISO).toBe('2026-10-17T18:00:00+02:00')
    expect(errorConsola).toHaveBeenCalled()
    errorConsola.mockRestore()
  })

  it('un partido sin programar no consulta los pabellones', async () => {
    const fetchMock = mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '17/10/2026', numero: '5' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [partido(1, '500', CLUB_ID, '0:00')],
    })

    const fixtures = await new RFEVBAdapter(CONTEXTO).getFixtures({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(fixtures[0].fechaPorConfirmar).toBe(true)
    expect(fetchMock.mock.calls.some(([url]) => url.toString().includes('getPabellonesClub'))).toBe(false)
  })
})

describe('RFEVBAdapter.getResults', () => {
  it('mapea el estado de cada partido del club propio según hora/finalizado/esAplazado', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '03/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
        {
          id: 3001, // confirmado: hora publicada, no finalizado, no aplazado
          fecha: '03/10/2026',
          hora: '19:45',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'COX CV COLLADO VILLALBA',
          equipo_visitante: 'RIVAL',
          clubLocalId: '9371',
          clubVisitanteId: '9875',
          finalizado: false,
          esAplazado: false,
        },
        {
          id: 3002, // finalizado, local: sets_favor/sets_contra se leen de sets_local/sets_visitante
          fecha: '03/10/2026',
          hora: '19:45',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'COX CV COLLADO VILLALBA',
          equipo_visitante: 'RIVAL',
          clubLocalId: '9371',
          clubVisitanteId: '9875',
          finalizado: true,
          esAplazado: false,
          sets_local: '3',
          sets_visitante: '1',
        },
        {
          id: 3003, // aplazado
          fecha: '03/10/2026',
          hora: '19:45',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'COX CV COLLADO VILLALBA',
          equipo_visitante: 'RIVAL',
          clubLocalId: '9371',
          clubVisitanteId: '9875',
          finalizado: false,
          esAplazado: true,
        },
        {
          // Partido ajeno al club (ni local ni visitante): debe filtrarse.
          id: 3004,
          fecha: '03/10/2026',
          hora: '17:30',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'AJENO A',
          equipo_visitante: 'AJENO B',
          clubLocalId: '9848',
          clubVisitanteId: '9495',
          finalizado: false,
          esAplazado: false,
        },
      ],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const resultados = await adapter.getResults({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(resultados).toEqual([
      { externalId: '3001', estado: 'confirmado' },
      { externalId: '3002', estado: 'finalizado', setsFavor: 3, setsContra: 1 },
      { externalId: '3003', estado: 'aplazado' },
    ])
  })

  // Mismo criterio que FMVBAdapter (issue #488): desglose de puntos por
  // set, descartando un quinto set "0"-"0" (partido decidido en 4).
  it('mapea detalleSets desde puntos_local_juego_1..5/puntos_visitante_juego_1..5', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '03/10/2026', numero: '1' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
        {
          id: 3005,
          fecha: '03/10/2026',
          hora: '19:45',
          pabellon: 'X',
          direccion: '',
          equipo_local: 'COX CV COLLADO VILLALBA',
          equipo_visitante: 'RIVAL',
          clubLocalId: '9371',
          clubVisitanteId: '9875',
          finalizado: true,
          esAplazado: false,
          sets_local: '3',
          sets_visitante: '1',
          puntos_local_juego_1: '25',
          puntos_visitante_juego_1: '20',
          puntos_local_juego_2: '17',
          puntos_visitante_juego_2: '25',
          puntos_local_juego_3: '25',
          puntos_visitante_juego_3: '18',
          puntos_local_juego_4: '25',
          puntos_visitante_juego_4: '23',
          puntos_local_juego_5: '0',
          puntos_visitante_juego_5: '0',
        },
      ],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const resultados = await adapter.getResults({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(resultados).toEqual([
      {
        externalId: '3005',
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
    ])
  })
})

describe('RFEVBAdapter.getStandings', () => {
  it('convierte los campos numéricos de texto a number y marca esEquipoPropio por club_Id', async () => {
    mockFetchConRespuestas({
      'competiciones/getClasificacionGrupo?grupoId=226': [
        { nombre: 'RIVAL A', posicion: '1', puntos: '18', jugados: '6', ganados: '6', perdidos: '0', club_Id: '9812' },
        {
          nombre: 'COX CV COLLADO VILLALBA',
          posicion: '2',
          puntos: '15',
          jugados: '6',
          ganados: '5',
          ganados3: '3',
          ganados2: '2',
          perdidos: '1',
          perdidos1: '1',
          perdidos0: '0',
          empatados: '0',
          sets_a_favor: '17',
          sets_en_contra: '9',
          puntos_a_favor: '590',
          puntos_en_contra: '540',
          sanciones: '0',
          club_Id: '9371',
        },
      ],
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const clasificacion = await adapter.getStandings({ externalId: '226', temporadaExterna: '2026-2027' })

    expect(clasificacion).toEqual([
      {
        equipoNombre: 'RIVAL A',
        posicion: 1,
        puntos: 18,
        partidosJugados: 6,
        partidosGanados: 6,
        partidosPerdidos: 0,
        // Feature #742: sin desglose en la respuesta, queda a null.
        partidosGanados3: null,
        partidosGanados2: null,
        partidosPerdidos1: null,
        partidosPerdidos0: null,
        setsFavor: null,
        setsContra: null,
        puntosFavor: null,
        puntosContra: null,
        clubIdExterno: '9812',
        esEquipoPropio: false,
      },
      {
        equipoNombre: 'COX CV COLLADO VILLALBA',
        posicion: 2,
        puntos: 15,
        partidosJugados: 6,
        partidosGanados: 5,
        partidosPerdidos: 1,
        partidosGanados3: 3,
        partidosGanados2: 2,
        partidosPerdidos1: 1,
        partidosPerdidos0: 0,
        setsFavor: 17,
        setsContra: 9,
        puntosFavor: 590,
        puntosContra: 540,
        clubIdExterno: '9371',
        esEquipoPropio: true,
      },
    ])
  })
})

describe('obtenerPabellonesClubRFEVB', () => {
  it('devuelve los pabellones del club con la dirección en campos sueltos (issue #509)', async () => {
    mockFetchConRespuestas({
      'equipos/getPabellonesClub?clubId=9371': [
        {
          id: 501,
          nombre: 'PABELLÓN MUNICIPAL',
          poblacion: 'COLLADO VILLALBA',
          direccion: 'AVENIDA DEL DEPORTE, 1',
          codigo_postal: '28400',
          urlGoogleMaps: null,
          latitud: null,
          longitud: null,
        },
      ],
    })

    const pabellones = await obtenerPabellonesClubRFEVB(CONTEXTO)

    expect(pabellones).toEqual([
      {
        externalId: '501',
        nombre: 'PABELLÓN MUNICIPAL',
        direccion: 'AVENIDA DEL DEPORTE, 1',
        poblacion: 'COLLADO VILLALBA',
        codigoPostal: '28400',
      },
    ])
  })

  it('sin el id del club en la temporada, pide configurarlo', async () => {
    await expect(obtenerPabellonesClubRFEVB({ ...CONTEXTO, configuracion: { gruposIds: GRUPOS_IDS } })).rejects.toThrow(
      'Configura «Id del club en RFEVB»'
    )
  })
})

describe('obtenerEscudoRFEVB', () => {
  it('pide el escudo por id de club y devuelve cuerpo + content-type', async () => {
    const bytes = new Uint8Array([7, 8, 9])
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(url.toString()).toBe(`${URL_BASE}escudos/fotoEscudoClub?Id=9371`)
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const escudo = await obtenerEscudoRFEVB('9371')

    expect(escudo).not.toBeNull()
    expect(escudo!.contentType).toBe('image/jpeg')
    expect(new Uint8Array(escudo!.cuerpo)).toEqual(bytes)
  })

  it('devuelve null si RFEVB responde con error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    const escudo = await obtenerEscudoRFEVB('id-inexistente')

    expect(escudo).toBeNull()
  })
})


describe('RFEVBAdapter.getCompetitionMatches', () => {
  // Feature #868: todos los partidos del grupo, no solo los del club propio, con local y visitante tal cual.
  it('devuelve también los partidos ajenos, sin perspectiva propia y con los sets de cada equipo', async () => {
    mockFetchConRespuestas({
      'competiciones/getJornadasGrupo?grupoId=226': [{ id: 672, fecha: '04/10/2026', numero: '3' }],
      'competiciones/getPartidosByJornada?jornadaId=672': [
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
          clubVisitanteId: '9371',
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
      ...pabellonesEn('27', '28911'),
      ...pabellonesEn('30', '28922'),
    })

    const adapter = new RFEVBAdapter(CONTEXTO)
    const partidos = await adapter.getCompetitionMatches({ externalId: '226', temporadaExterna: '2026-2027' })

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
    expect(partidos[1]).toMatchObject({ externalId: '2', estado: 'confirmado', localClubIdExterno: '30', visitanteClubIdExterno: '9371' })
    expect(partidos[1]).not.toHaveProperty('setsLocal')
    expect(partidos[2]).toMatchObject({ externalId: '3', estado: 'pendiente_programacion', fechaPorConfirmar: true })
  })
})
