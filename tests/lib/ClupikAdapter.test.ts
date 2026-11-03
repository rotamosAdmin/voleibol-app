import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClupikAdapter } from '@/lib/competiciones/proveedores/ClupikAdapter'
import { ERROR_CLUPIK_SIN_RESPUESTA, obtenerEscudoClupik } from '@/lib/competiciones/proveedores/ClienteClupik'
import { leerCalendarioClupik, leerClasificacionClupik } from '@/lib/competiciones/proveedores/paginasClupik'
import { esProveedorClupik, obtenerEscudoDelProveedor, proveedorConEscudos } from '@/lib/competiciones/proveedores/construirAdaptador'
import type { CompetitionRef } from '@/lib/competiciones/proveedores/CompetitionProvider'

// Feature #1062: adaptador de Clupik (ADS Sierra). Nunca se pide nada a
// clupik.pro: su reto anti-bots bloquea durante horas. Las páginas son copias
// guardadas desde el navegador (tests/fixtures/clupik/), de Cadete Femenino
// 2025-26, 2ª Fase: GRUPO ORO (torneo 1323938, grupo 3675096; calendario de
// todas las jornadas y clasificación), con las imágenes apuntando a su URL
// real de cdn.leverade.com.

const FIXTURES = join(process.cwd(), 'tests/fixtures/clupik')
const fixture = (nombre: string) => readFileSync(join(FIXTURES, nombre), 'utf-8')
const CALENDARIO = fixture('calendario-oro.html')
const CLASIFICACION = fixture('clasificacion-oro.html')
const CLASIFICACION_SIN_RESULTADOS = fixture('clasificacion-sin-resultados.html')

const URL_CALENDARIO = 'https://clupik.pro/es/tournament/1323938/calendar/3675096/all'
const URL_CLASIFICACION = 'https://clupik.pro/es/tournament/1323938/ranking/3675096'

/** COLLADO VILLALBA A, 7.º del grupo. */
const COLLADO_A = '15686520'
const REF: CompetitionRef = { externalId: '1323938-3675096', temporadaExterna: '8670', equipoExterno: COLLADO_A }

function mockFetch(paginas: Record<string, string | Response>) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const pagina = paginas[url.toString()]
    if (pagina === undefined) throw new Error(`Petición inesperada: ${url}`)
    return typeof pagina === 'string' ? new Response(pagina, { status: 200, headers: { 'Content-Type': 'text/html' } }) : pagina
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function mockGrupo(calendario = CALENDARIO, clasificacion = CLASIFICACION) {
  return mockFetch({ [URL_CALENDARIO]: calendario, [URL_CLASIFICACION]: clasificacion })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Una fila del calendario con la anatomía de la página real. */
function filaCalendario(opciones: { partido?: string; equipos: string[]; dataSort?: string; parciales?: [string, string][] }): string {
  const equipos = opciones.equipos
    .map((n) => `<span><img alt="${n}" src="https://cdn.leverade.com/thumbnails/Aa${n.replace(/\W/g, '')}.30x30.jpg"><span class="ellipsis" title="${n}">${n}</span></span>`)
    .join(' ')
  const enlace = opciones.partido ? `<a href="https://clupik.pro/es/tournament/1/match/${opciones.partido}/results"><span class="sr-only">Ver</span></a>` : ''
  const fecha = opciones.dataSort ? `<span data-sort="${opciones.dataSort}">Sáb <span class="ellipsis" title="Pabellón">Pabellón</span></span>` : ''
  const parciales = (opciones.parciales ?? [])
    .map(([a, b]) => `<span class="vertical-result"><span class="partial-result">${a}</span><span class="partial-result">${b}</span></span>`)
    .join('')
  return `<tr><td class="colstyle-equipo">${enlace}${equipos}</td><td class="colstyle-fecha">${fecha}</td><td class="colstyle-parciales">${parciales}</td></tr>`
}

function paginaCalendario(...filas: string[]): string {
  return `<html><body><h2>Jornada 3 <span class="text-light-gray">21/02/26</span></h2><table><tbody>${filas.join('')}</tbody></table></body></html>`
}

describe('ClupikAdapter: partidos del equipo propio', () => {
  it('getFixtures: las 9 jornadas, con la hora UTC de data-sort (no el texto «GMT+1»), rival, pabellón y escudos', async () => {
    mockGrupo()

    const fixtures = await new ClupikAdapter().getFixtures(REF)

    expect(fixtures).toHaveLength(9)
    expect(fixtures[0]).toEqual(
      {
        externalId: '144255507',
        rival: 'ALPEDRETE A',
        // «Sáb, 07/02/2026 12:30 GMT+1» en el texto; data-sort «2026-02-07 11:30:00».
        fechaHoraISO: '2026-02-07T11:30:00.000Z',
        fechaPorConfirmar: false,
        esLocal: false,
        jornada: '1',
        lugar: 'Complejo Deportivo de Alpedrete',
        clubIdExterno: 'AaTvLwpRmWhk',
        rivalClubIdExterno: 'AaOMOlymyDUY',
      }
    )
    // En horario de verano: «11/04/2026 12:45 GMT+1» en el texto, 10:45 UTC en data-sort.
    expect(fixtures[6]).toMatchObject({ externalId: '144255540', jornada: '7', fechaHoraISO: '2026-04-11T10:45:00.000Z' })
    expect(fixtures.map((f) => f.jornada)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('getResults: sets y puntos de cada set desde nuestra perspectiva', async () => {
    mockGrupo()

    const resultados = await new ClupikAdapter().getResults(REF)

    expect(resultados).toHaveLength(9)
    expect(resultados.every((r) => r.estado === 'finalizado')).toBe(true)
    // ALPEDRETE A 2-1 COLLADO VILLALBA A (18-25, 24-13, 15-4).
    expect(resultados[0]).toEqual(
      {
        externalId: '144255507',
        estado: 'finalizado',
        setsFavor: 1,
        setsContra: 2,
        detalleSets: [
          { favor: 25, contra: 18 },
          { favor: 13, contra: 24 },
          { favor: 4, contra: 15 },
        ],
      }
    )
    // De local: COLLADO VILLALBA A 2-0 BECERRIL DE LA SIERRA BLANCO.
    expect(resultados[3]).toEqual({
      externalId: '144255523',
      estado: 'finalizado',
      setsFavor: 2,
      setsContra: 0,
      detalleSets: [
        { favor: 25, contra: 17 },
        { favor: 25, contra: 23 },
      ],
    })
  })

  it('de local, la perspectiva es la del equipo local', async () => {
    mockGrupo()

    const ref = { ...REF, equipoExterno: '15686531' } // DRAGONS MORALZARZAL, 2-0 a EL ESCORIAL B
    const [fixture] = await new ClupikAdapter().getFixtures(ref)
    const [resultado] = await new ClupikAdapter().getResults(ref)

    expect(fixture).toMatchObject({ externalId: '144255509', esLocal: true, rival: 'EL ESCORIAL B', fechaHoraISO: '2026-02-07T08:30:00.000Z' })
    // El tercer set, sin jugar («‐»), no aparece.
    expect(resultado).toEqual({
      externalId: '144255509',
      estado: 'finalizado',
      setsFavor: 2,
      setsContra: 0,
      detalleSets: [
        { favor: 25, contra: 0 },
        { favor: 25, contra: 0 },
      ],
    })
  })

  it('un partido sin jugar no tiene sets, y las filas de «descansa» se descartan', async () => {
    const calendario = paginaCalendario(
      filaCalendario({ partido: '901', equipos: ['ALPEDRETE A', 'COLLADO VILLALBA A'], dataSort: '2 2026-02-21 09:15:00 X', parciales: [['‐', '‐'], ['‐', '‐']] }),
      filaCalendario({ equipos: ['CERCEDILLA'] })
    )
    mockGrupo(calendario)

    const adaptador = new ClupikAdapter()
    const [fixtures, resultados, partidos] = await Promise.all([adaptador.getFixtures(REF), adaptador.getResults(REF), adaptador.getCompetitionMatches(REF)])

    expect(fixtures).toEqual([expect.objectContaining({ externalId: '901', jornada: '3', fechaHoraISO: '2026-02-21T09:15:00.000Z', fechaPorConfirmar: false })])
    expect(resultados).toEqual([{ externalId: '901', estado: 'confirmado' }])
    expect(partidos).toHaveLength(1)
  })

  it('un partido todavía sin hora queda con la fecha de su jornada, por confirmar', async () => {
    mockGrupo(paginaCalendario(filaCalendario({ partido: '902', equipos: ['COLLADO VILLALBA A', 'CERCEDILLA'] })))

    const adaptador = new ClupikAdapter()
    const [fixture] = await adaptador.getFixtures(REF)
    const [resultado] = await adaptador.getResults(REF)

    expect(fixture).toMatchObject({ fechaHoraISO: '2026-02-21T12:00:00.000Z', fechaPorConfirmar: true, esLocal: true, lugar: null })
    expect(resultado).toEqual({ externalId: '902', estado: 'pendiente_programacion' })
  })
})

describe('ClupikAdapter: grupo completo y clasificación', () => {
  it('getCompetitionMatches: todos los partidos del grupo, local y visitante tal cual', async () => {
    mockGrupo()

    const partidos = await new ClupikAdapter().getCompetitionMatches(REF)

    expect(partidos).toHaveLength(45)
    expect(partidos.slice(0, 5).map((p) => p.externalId)).toEqual(['144255509', '144255508', '144255510', '144255506', '144255507'])
    expect(partidos[3]).toEqual({
      externalId: '144255506',
      jornada: '1',
      fechaHoraISO: '2026-02-07T10:00:00.000Z',
      fechaPorConfirmar: false,
      localNombre: 'COLLADO MEDIANO',
      localClubIdExterno: 'AasSCEoEijcF',
      visitanteNombre: 'CERCEDILLA',
      visitanteClubIdExterno: 'Aa0hsz9YeSwV',
      estado: 'finalizado',
      setsLocal: 2,
      setsVisitante: 1,
      detalleSets: [
        { local: 25, visitante: 10 },
        { local: 21, visitante: 25 },
        { local: 15, visitante: 12 },
      ],
    })
  })

  it('getStandings: puntos tal cual, nuestra fila por id de equipo (no por club) y sin desglose a 5 sets', async () => {
    mockGrupo()

    const clasificacion = await new ClupikAdapter().getStandings(REF)

    expect(clasificacion).toHaveLength(10)
    expect(clasificacion.filter((f) => f.esEquipoPropio).map((f) => f.equipoNombre)).toEqual(['COLLADO VILLALBA A'])
    expect(clasificacion[6]).toEqual({
      equipoNombre: 'COLLADO VILLALBA A',
      posicion: 7,
      puntos: 13,
      partidosJugados: 9,
      partidosGanados: 3,
      partidosPerdidos: 6,
      setsFavor: 10,
      setsContra: 13,
      puntosFavor: 415,
      clubIdExterno: 'AaTvLwpRmWhk',
      esEquipoPropio: true,
    })
    // EL ESCORIAL A y B comparten club (y escudo); solo uno es el propio si el id es el suyo.
    const escorial = clasificacion.filter((f) => f.clubIdExterno === 'AaumQpmpDLXH')
    expect(escorial.map((f) => f.equipoNombre)).toEqual(['EL ESCORIAL A', 'EL ESCORIAL B'])
  })

  it('un grupo sin partidos jugados ya lista todos sus equipos', () => {
    const filas = leerClasificacionClupik(CLASIFICACION_SIN_RESULTADOS)

    expect(filas).toHaveLength(12)
    expect(filas.every((f) => f.jugados === 0 && /^\d+$/.test(f.equipoId))).toBe(true)
    expect(filas.map((f) => f.nombre)).toContain('EMC COLLADO VILLALBA')
  })
})

describe('ClupikAdapter: peticiones y errores', () => {
  it('pide cada página una sola vez por sincronización, aunque se llamen las cuatro operaciones a la vez', async () => {
    const fetchMock = mockGrupo()

    const adaptador = new ClupikAdapter()
    await Promise.all([adaptador.getFixtures(REF), adaptador.getResults(REF), adaptador.getStandings(REF), adaptador.getCompetitionMatches(REF)])

    expect(fetchMock.mock.calls.map(([url]) => url.toString()).sort()).toEqual([URL_CALENDARIO, URL_CLASIFICACION])
  })

  it('un 429 es un error de sincronización, sin reintentos', async () => {
    const fetchMock = mockFetch({ [URL_CALENDARIO]: new Response('Too Many Requests', { status: 429 }), [URL_CLASIFICACION]: CLASIFICACION })

    await expect(new ClupikAdapter().getFixtures(REF)).rejects.toThrow(ERROR_CLUPIK_SIN_RESPUESTA)
    expect(fetchMock.mock.calls.filter(([url]) => url.toString() === URL_CALENDARIO)).toHaveLength(1)
  })

  it('la página «Comprobando tu navegador» también, aunque llegue con 200', async () => {
    const reto = '<html><head><title>Comprobando tu navegador…</title></head><body><script>/* prueba de trabajo */</script></body></html>'
    mockGrupo(CALENDARIO, reto)

    await expect(new ClupikAdapter().getStandings(REF)).rejects.toThrow(ERROR_CLUPIK_SIN_RESPUESTA)
  })

  it('un fallo de red o un tiempo agotado, también', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))))

    await expect(new ClupikAdapter().getResults(REF)).rejects.toThrow(ERROR_CLUPIK_SIN_RESPUESTA)
  })

  it('si el equipo propio no está en la clasificación del grupo, falla con un mensaje claro sin adivinar', async () => {
    mockGrupo()

    await expect(new ClupikAdapter().getFixtures({ ...REF, equipoExterno: '99999999' })).rejects.toThrow(
      'El equipo 99999999 no está en la clasificación de este grupo de Clupik'
    )
  })

  it('sin equipo propio o con un id de competición mal formado, falla sin pedir nada', async () => {
    const fetchMock = mockGrupo()

    await expect(new ClupikAdapter().getFixtures({ ...REF, equipoExterno: null })).rejects.toThrow('Falta el equipo del club en Clupik')
    await expect(new ClupikAdapter().getFixtures({ ...REF, externalId: '3675096' })).rejects.toThrow('<torneo>-<grupo>')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('un cambio en la página se ve como error, no como datos falsos', () => {
    const sinEnlace = CLASIFICACION.replace('https://clupik.pro/es/team/15686520', 'https://clupik.pro/es/otra-cosa')
    expect(() => leerClasificacionClupik(sinEnlace)).toThrow('Clupik ha cambiado el formato de su página')

    const sinRival = paginaCalendario(filaCalendario({ partido: '903', equipos: ['COLLADO VILLALBA A'] }))
    expect(() => leerCalendarioClupik(sinRival)).toThrow('Clupik ha cambiado el formato de su página')
  })

  it('solo acepta enlaces de clupik.pro y escudos de cdn.leverade.com', () => {
    const ajeno = paginaCalendario(filaCalendario({ partido: '904', equipos: ['A', 'B'], dataSort: '2 2026-02-21 09:15:00 X' }))
      .replace('https://cdn.leverade.com/thumbnails/AaA.30x30.jpg', 'https://otro.example/thumbnails/AaA.30x30.jpg')
      .replace('https://clupik.pro/es/tournament/1/match/904/results', 'https://otro.example/es/tournament/1/match/904/results')
    expect(() => leerCalendarioClupik(ajeno)).toThrow('partido sin enlace')

    const [partido] = leerCalendarioClupik(ajeno.replace('https://otro.example/es/tournament', 'https://clupik.pro/es/tournament'))
    expect(partido.local.escudo).toBeNull()
    expect(partido.visitante.escudo).toBe('AaB')
  })
})

describe('escudos de Clupik', () => {
  it('se reconocen por el código del proveedor (`clupik-…`), como los de una liga', () => {
    expect(esProveedorClupik('clupik-ads-sierra')).toBe(true)
    expect(proveedorConEscudos('clupik-ads-sierra')).toBe(true)
    expect(esProveedorClupik('ads-sierra')).toBe(false)
    expect(esProveedorClupik('clupik-../x')).toBe(false)
  })

  it('se piden al CDN de Leverade por la clave de la imagen, en el mayor tamaño que exista', async () => {
    // El CDN solo sirve las miniaturas ya generadas: un tamaño que no existe da 403 AccessDenied.
    const fetchMock = vi.fn(async (url: string | URL) =>
      url.toString().endsWith('.30x30.jpg')
        ? new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
        : new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 })
    )
    vi.stubGlobal('fetch', fetchMock)

    const escudo = await obtenerEscudoDelProveedor('clupik-ads-sierra', 'AaTvLwpRmWhk')

    expect(fetchMock.mock.calls.map(([url]) => url.toString())).toEqual([
      'https://cdn.leverade.com/thumbnails/AaTvLwpRmWhk.90x90.jpg',
      'https://cdn.leverade.com/thumbnails/AaTvLwpRmWhk.30x30.jpg',
    ])
    expect(escudo?.contentType).toBe('image/jpeg')
  })

  it('si no existe ninguna miniatura, el club queda sin escudo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })))

    expect(await obtenerEscudoClupik('AaTvLwpRmWhk')).toBeNull()
  })

  it('una clave que no es la de una imagen no se pide', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect(await obtenerEscudoClupik('../../otro')).toBeNull()
    expect(await obtenerEscudoClupik('Aa-b')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('ClupikAdapter: catálogo', () => {
  it('no descarga catálogo: el grupo se elige por niveles (#1063)', async () => {
    await expect(new ClupikAdapter().listCompetitions('9398')).rejects.toThrow('Clupik no tiene un catálogo')
  })
})
