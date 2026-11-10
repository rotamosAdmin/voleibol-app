import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ClupikAdapter, CATEGORIAS_CLUPIK, nombreDeFase, nombreDeGrupo } from '@/lib/competiciones/proveedores/ClupikAdapter'
import { carpetaDeTemporada, ClienteClupik } from '@/lib/competiciones/proveedores/ClienteClupik'
import { MARCADOR_CARPETA } from '@/lib/competiciones/proveedores/almacenClupik'
import { identificarPaginaClupik, leerCalendarioClupik, leerClasificacionClupik } from '@/lib/competiciones/proveedores/paginasClupik'
import { proveedorConEscudos } from '@/lib/competiciones/proveedores/construirAdaptador'
import type { CompetitionRef, ContextoOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'
import {
  almacenClupikDePrueba,
  EQUIPO_COLLADO_A,
  fixtureClupik,
  GRUPO_ORO,
  paginasGrupoOro,
  TEMPORADA_CLUPIK,
} from '../setup/almacenClupikDePrueba'

// Features #1062 y #1063: adaptador de Clupik (ADS Sierra). La app no pide
// nada a clupik.pro (su reto anti-bots la bloquea): lee las páginas que el
// admin guarda desde su navegador y sube a Storage, aquí en memoria.

const CALENDARIO = fixtureClupik('calendario-oro.html')
const CLASIFICACION = fixtureClupik('clasificacion-oro.html')
const CLASIFICACION_SIN_RESULTADOS = fixtureClupik('clasificacion-sin-resultados.html')
const CARPETA = `${TEMPORADA_CLUPIK}/${GRUPO_ORO}`

const REF: CompetitionRef = { externalId: GRUPO_ORO, temporadaExterna: TEMPORADA_CLUPIK, equipoExterno: EQUIPO_COLLADO_A }

function adaptadorDeGrupo(paginas: Parameters<typeof almacenClupikDePrueba>[0] = paginasGrupoOro()) {
  const almacen = almacenClupikDePrueba(paginas)
  return { adaptador: new ClupikAdapter(undefined, new ClienteClupik(almacen)), almacen }
}

function grupoConCalendario(calendario: string) {
  return adaptadorDeGrupo({ [`${CARPETA}/calendario.html`]: calendario, [`${CARPETA}/clasificacion.html`]: CLASIFICACION })
}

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
  return `<html><head><link rel="canonical" href="https://clupik.pro/es/tournament/1323938/calendar/3675096/all"></head><body><h2>Jornada 3 <span class="text-light-gray">21/02/26</span></h2><table><tbody>${filas.join('')}</tbody></table></body></html>`
}

describe('ClupikAdapter: partidos del equipo propio', () => {
  it('getFixtures: las 9 jornadas, con la hora UTC de data-sort (no el texto «GMT+1»), rival y pabellón, sin escudos', async () => {
    const fixtures = await adaptadorDeGrupo().adaptador.getFixtures(REF)

    expect(fixtures).toHaveLength(9)
    expect(fixtures[0]).toEqual({
      externalId: '144255507',
      rival: 'ALPEDRETE A',
      // «Sáb, 07/02/2026 12:30 GMT+1» en el texto; data-sort «2026-02-07 11:30:00».
      fechaHoraISO: '2026-02-07T11:30:00.000Z',
      fechaPorConfirmar: false,
      esLocal: false,
      jornada: '1',
      lugar: 'Complejo Deportivo de Alpedrete',
      clubIdExterno: null,
      rivalClubIdExterno: null,
    })
    // En horario de verano: «11/04/2026 12:45 GMT+1» en el texto, 10:45 UTC en data-sort.
    expect(fixtures[6]).toMatchObject({ externalId: '144255540', jornada: '7', fechaHoraISO: '2026-04-11T10:45:00.000Z' })
    expect(fixtures.map((f) => f.jornada)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('getResults: sets y puntos de cada set desde nuestra perspectiva', async () => {
    const resultados = await adaptadorDeGrupo().adaptador.getResults(REF)

    expect(resultados).toHaveLength(9)
    expect(resultados.every((r) => r.estado === 'finalizado')).toBe(true)
    // ALPEDRETE A 2-1 COLLADO VILLALBA A (18-25, 24-13, 15-4).
    expect(resultados[0]).toEqual({
      externalId: '144255507',
      estado: 'finalizado',
      setsFavor: 1,
      setsContra: 2,
      detalleSets: [
        { favor: 25, contra: 18 },
        { favor: 13, contra: 24 },
        { favor: 4, contra: 15 },
      ],
    })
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
    const ref = { ...REF, equipoExterno: '15686531' } // DRAGONS MORALZARZAL, 2-0 a EL ESCORIAL B
    const { adaptador } = adaptadorDeGrupo()
    const [fixture] = await adaptador.getFixtures(ref)
    const [resultado] = await adaptador.getResults(ref)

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
    const { adaptador } = grupoConCalendario(
      paginaCalendario(
        filaCalendario({ partido: '901', equipos: ['ALPEDRETE A', 'COLLADO VILLALBA A'], dataSort: '2 2026-02-21 09:15:00 X', parciales: [['‐', '‐'], ['‐', '‐']] }),
        filaCalendario({ equipos: ['CERCEDILLA'] })
      )
    )

    const [fixtures, resultados, partidos] = await Promise.all([adaptador.getFixtures(REF), adaptador.getResults(REF), adaptador.getCompetitionMatches(REF)])

    expect(fixtures).toEqual([expect.objectContaining({ externalId: '901', jornada: '3', fechaHoraISO: '2026-02-21T09:15:00.000Z', fechaPorConfirmar: false })])
    expect(resultados).toEqual([{ externalId: '901', estado: 'confirmado' }])
    expect(partidos).toHaveLength(1)
  })

  it('la fila de «descansa» se descarta aunque lleve enlace «Ver», y una fecha «9999-99-99» es un partido sin hora', async () => {
    const descansaConEnlace =
      '<tr><td class="colstyle-equipo"><a href="https://clupik.pro/es/tournament/1/match/907/results"><span class="sr-only">Ver</span></a><span><span class="ellipsis" title="CERCEDILLA">CERCEDILLA</span></span> descansa</td></tr>'
    const { adaptador } = grupoConCalendario(
      paginaCalendario(
        descansaConEnlace,
        filaCalendario({ partido: '908', equipos: ['COLLADO VILLALBA A', 'CERCEDILLA'], dataSort: '0 9999-99-99 99:99:99 COLLADO VILLALBA A' })
      )
    )

    const fixtures = await adaptador.getFixtures(REF)

    expect(fixtures).toEqual([expect.objectContaining({ externalId: '908', fechaHoraISO: '2026-02-21T12:00:00.000Z', fechaPorConfirmar: true })])
  })

  it('un partido todavía sin hora queda con la fecha de su jornada, por confirmar', async () => {
    const { adaptador } = grupoConCalendario(paginaCalendario(filaCalendario({ partido: '902', equipos: ['COLLADO VILLALBA A', 'CERCEDILLA'] })))

    const [fixture] = await adaptador.getFixtures(REF)
    const [resultado] = await adaptador.getResults(REF)

    expect(fixture).toMatchObject({ fechaHoraISO: '2026-02-21T12:00:00.000Z', fechaPorConfirmar: true, esLocal: true, lugar: null })
    expect(resultado).toEqual({ externalId: '902', estado: 'pendiente_programacion' })
  })
})

describe('ClupikAdapter: grupo completo y clasificación', () => {
  it('getCompetitionMatches: todos los partidos del grupo, local y visitante tal cual', async () => {
    const partidos = await adaptadorDeGrupo().adaptador.getCompetitionMatches(REF)

    expect(partidos).toHaveLength(45)
    expect(partidos.slice(0, 5).map((p) => p.externalId)).toEqual(['144255509', '144255508', '144255510', '144255506', '144255507'])
    expect(partidos[3]).toEqual({
      externalId: '144255506',
      jornada: '1',
      fechaHoraISO: '2026-02-07T10:00:00.000Z',
      fechaPorConfirmar: false,
      localNombre: 'COLLADO MEDIANO',
      localClubIdExterno: null,
      visitanteNombre: 'CERCEDILLA',
      visitanteClubIdExterno: null,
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
    const clasificacion = await adaptadorDeGrupo().adaptador.getStandings(REF)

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
      clubIdExterno: null,
      esEquipoPropio: true,
    })
  })

  it('un grupo sin partidos jugados ya lista todos sus equipos', () => {
    const filas = leerClasificacionClupik(CLASIFICACION_SIN_RESULTADOS)

    expect(filas).toHaveLength(12)
    expect(filas.every((f) => f.jugados === 0 && /^\d+$/.test(f.equipoId))).toBe(true)
    expect(filas.map((f) => f.nombre)).toContain('EMC COLLADO VILLALBA')
  })

  it('Clupik no tiene escudos que pedir', () => {
    expect(proveedorConEscudos('clupik-ads-sierra')).toBe(false)
  })
})

describe('ClupikAdapter: páginas subidas a Storage', () => {
  it('lee cada página una sola vez por sincronización, aunque se llamen las cuatro operaciones a la vez', async () => {
    const { adaptador, almacen } = adaptadorDeGrupo()

    await Promise.all([adaptador.getFixtures(REF), adaptador.getResults(REF), adaptador.getStandings(REF), adaptador.getCompetitionMatches(REF)])

    expect(almacen.leer).toHaveBeenCalledTimes(2)
  })

  it('cada página dice qué es por su dirección, no por el nombre del fichero', () => {
    expect(identificarPaginaClupik(CALENDARIO)).toEqual({ tipo: 'calendario', torneo: '1323938', grupo: '3675096', todasLasJornadas: true })
    expect(identificarPaginaClupik(CLASIFICACION)).toEqual({ tipo: 'clasificacion', torneo: '1323938', grupo: '3675096', todasLasJornadas: false })
    // La clasificación del primer grupo no lleva el grupo en la dirección.
    expect(identificarPaginaClupik(CLASIFICACION_SIN_RESULTADOS)).toMatchObject({ tipo: 'clasificacion', torneo: '1345006', grupo: null })
    expect(identificarPaginaClupik('<html><head><link rel="canonical" href="https://otro.example/es/tournament/1/ranking"></head></html>')).toBeNull()
  })

  it('con varias páginas del mismo tipo vale la última subida', async () => {
    const vieja = paginaCalendario(filaCalendario({ partido: '905', equipos: ['COLLADO VILLALBA A', 'CERCEDILLA'], dataSort: '2 2026-02-21 09:15:00 X' }))
    const { adaptador } = adaptadorDeGrupo({
      ...paginasGrupoOro(),
      [`${CARPETA}/calendario-semana-pasada.html`]: { html: vieja, actualizadoEn: '2026-01-01T10:00:00Z' },
    })

    expect(await adaptador.getFixtures(REF)).toHaveLength(9)
  })

  it('falta una de las dos páginas', async () => {
    const [calendario, clasificacion] = Object.entries(paginasGrupoOro())

    await expect(adaptadorDeGrupo(Object.fromEntries([clasificacion])).adaptador.getFixtures(REF)).rejects.toThrow('Falta la página de Calendario')
    await expect(adaptadorDeGrupo(Object.fromEntries([calendario])).adaptador.getFixtures(REF)).rejects.toThrow('Falta la página de Clasificación')
  })

  it('el calendario tiene que ser el de todas las jornadas', async () => {
    const soloLaVigente = CALENDARIO.replaceAll('/calendar/3675096/all', '/calendar/3675096')

    await expect(grupoConCalendario(soloLaVigente).adaptador.getFixtures(REF)).rejects.toThrow('no es el de todas las jornadas')
  })

  it('una categoría de una sola competición (sin fases ni grupos) se lee igual que un grupo', async () => {
    const carpeta = `${TEMPORADA_CLUPIK}/alevin-femenino`
    const { adaptador } = adaptadorDeGrupo(paginasGrupoOro(carpeta))
    const ref: CompetitionRef = { ...REF, externalId: 'alevin-femenino' }

    expect(await adaptador.getFixtures(ref)).toHaveLength(9)
    expect(await adaptador.getStandings(ref)).toHaveLength(10)
    expect((await adaptador.listarEquiposExternos(ref)).map((e) => e.id)).toContain(EQUIPO_COLLADO_A)
  })

  it('una fase sin grupos se lee igual que un grupo', async () => {
    const { adaptador } = adaptadorDeGrupo(paginasGrupoOro(`${TEMPORADA_CLUPIK}/alevin-femenino/liga`))

    expect(await adaptador.getFixtures({ ...REF, externalId: 'alevin-femenino/liga' })).toHaveLength(9)
  })

  it('el calendario y la clasificación tienen que ser del mismo grupo', async () => {
    const otroGrupo = CALENDARIO.replaceAll('/calendar/3675096/all', '/calendar/3675097/all')

    await expect(grupoConCalendario(otroGrupo).adaptador.getFixtures(REF)).rejects.toThrow('no son del mismo grupo')
  })

  it('la pantalla «Comprobando tu navegador» o una página que no es de un grupo se rechazan con su nombre', async () => {
    const reto = '<html><head><title>Comprobando tu navegador…</title></head><body></body></html>'

    await expect(grupoConCalendario(reto).adaptador.getFixtures(REF)).rejects.toThrow('«calendario.html» (carpeta')
    await expect(grupoConCalendario(reto).adaptador.getFixtures(REF)).rejects.toThrow('Comprobando tu navegador')
    await expect(grupoConCalendario('<html><body>Otra</body></html>').adaptador.getFixtures(REF)).rejects.toThrow(
      'no es un calendario ni una clasificación de Clupik'
    )
  })

  it('si el equipo propio no está en la clasificación del grupo, falla con un mensaje claro sin adivinar', async () => {
    await expect(adaptadorDeGrupo().adaptador.getFixtures({ ...REF, equipoExterno: '99999999' })).rejects.toThrow(
      `El equipo 99999999 no está en la clasificación de la carpeta «${CARPETA}»`
    )
  })

  it('sin equipo propio o con una competición mal formada, falla sin leer nada', async () => {
    const { adaptador, almacen } = adaptadorDeGrupo()

    await expect(adaptador.getFixtures({ ...REF, equipoExterno: null })).rejects.toThrow('Falta el equipo del club en Clupik')
    await expect(adaptador.getFixtures({ ...REF, externalId: 'Cadete Femenino' })).rejects.toThrow('<categoría>[/<fase>[/<grupo>]]')
    await expect(adaptador.getFixtures({ ...REF, externalId: '../otro/grupo' })).rejects.toThrow('<categoría>[/<fase>[/<grupo>]]')
    await expect(adaptador.getFixtures({ ...REF, externalId: 'cadete-femenino/1fase/grupo1/otro' })).rejects.toThrow('<categoría>[/<fase>[/<grupo>]]')
    expect(almacen.ficherosHtml).not.toHaveBeenCalled()
  })

  it('un cambio en la página se ve como error, no como datos falsos', () => {
    const sinEnlace = CLASIFICACION.replace('https://clupik.pro/es/team/15686520', 'https://clupik.pro/es/otra-cosa')
    expect(() => leerClasificacionClupik(sinEnlace)).toThrow('Clupik ha cambiado el formato de su página')

    const sinRival = paginaCalendario(filaCalendario({ partido: '903', equipos: ['COLLADO VILLALBA A'] }))
    expect(() => leerCalendarioClupik(sinRival)).toThrow('Clupik ha cambiado el formato de su página')
  })

  it('solo acepta enlaces de clupik.pro', () => {
    const ajeno = paginaCalendario(filaCalendario({ partido: '904', equipos: ['A', 'B'], dataSort: '2 2026-02-21 09:15:00 X' })).replace(
      'https://clupik.pro/es/tournament/1/match/904/results',
      'https://otro.example/es/tournament/1/match/904/results'
    )
    expect(() => leerCalendarioClupik(ajeno)).toThrow('partido sin enlace')
  })
})

describe('ClupikAdapter: catálogo y equipos', () => {
  const contexto = (configuracion: ContextoOrganizador['configuracion'] = {}): ContextoOrganizador => ({
    temporada: { id: 't', nombre: 'Temporada 2025/26' },
    proveedorNombre: 'ADS Sierra',
    configuracion,
  })

  it('la carpeta de la temporada es su nombre en minúsculas y con guiones', () => {
    expect(carpetaDeTemporada('Temporada 2025/26')).toBe(TEMPORADA_CLUPIK)
    expect(carpetaDeTemporada('  Cádete  ')).toBe('cadete')
  })

  it('las fases y los grupos se nombran a partir de su carpeta', () => {
    expect(nombreDeFase('1fase')).toBe('1ª Fase')
    expect(nombreDeFase('final')).toBe('Final')
    expect(nombreDeGrupo('grupo1')).toBe('Grupo 1')
    expect(nombreDeGrupo('grupooro')).toBe('Grupo Oro')
    expect(nombreDeGrupo('grupo-plata')).toBe('Grupo Plata')
  })

  it('«Actualizar catálogo» crea las carpetas de las categorías que faltan y trae un grupo por carpeta', async () => {
    const almacen = almacenClupikDePrueba({
      ...paginasGrupoOro(),
      [`${TEMPORADA_CLUPIK}/cadete-femenino/1fase/grupo1/${MARCADOR_CARPETA}`]: '',
    })

    const catalogo = await new ClupikAdapter(contexto(), new ClienteClupik(almacen)).listCompetitions('ADS Sierra')

    expect(catalogo).toEqual([
      { externalId: 'cadete-femenino/1fase/grupo1', temporadaExterna: TEMPORADA_CLUPIK, categoria: 'cadete', genero: 'femenino', division: '1ª Fase', grupo: 'Grupo 1' },
      { externalId: GRUPO_ORO, temporadaExterna: TEMPORADA_CLUPIK, categoria: 'cadete', genero: 'femenino', division: '2ª Fase', grupo: 'Grupo Oro' },
    ])
    expect(almacen.crearCarpeta.mock.calls.map(([ruta]) => ruta)).toEqual(
      CATEGORIAS_CLUPIK.filter((c) => c.carpeta !== 'cadete-femenino').map((c) => `${TEMPORADA_CLUPIK}/${c.carpeta}`)
    )
  })

  it('una categoría sin fases ni grupos y una fase sin grupos entran en el catálogo como una competición más', async () => {
    const almacen = almacenClupikDePrueba({
      ...paginasGrupoOro(`${TEMPORADA_CLUPIK}/alevin-femenino`),
      ...paginasGrupoOro(`${TEMPORADA_CLUPIK}/infantil-mixto/liga`),
    })

    const catalogo = await new ClupikAdapter(contexto(), new ClienteClupik(almacen)).listCompetitions('ADS Sierra')

    expect(catalogo).toEqual([
      { externalId: 'alevin-femenino', temporadaExterna: TEMPORADA_CLUPIK, categoria: 'alevin', genero: 'femenino', division: null, grupo: null },
      { externalId: 'infantil-mixto/liga', temporadaExterna: TEMPORADA_CLUPIK, categoria: 'infantil', genero: 'mixto', division: 'Liga', grupo: null },
    ])
  })

  it('una categoría con páginas y fases con grupos lista las dos cosas (el script de subida ya las señala)', async () => {
    const almacen = almacenClupikDePrueba({
      ...paginasGrupoOro(`${TEMPORADA_CLUPIK}/cadete-femenino`),
      [`${TEMPORADA_CLUPIK}/cadete-femenino/1fase/grupo1/${MARCADOR_CARPETA}`]: '',
    })

    const catalogo = await new ClupikAdapter(contexto(), new ClienteClupik(almacen)).listCompetitions('ADS Sierra')

    expect(catalogo.map((c) => c.externalId)).toEqual(['cadete-femenino', 'cadete-femenino/1fase/grupo1'])
  })

  it('las diez categorías de ADS Sierra, con la categoría y el género del catálogo de la app', () => {
    expect(CATEGORIAS_CLUPIK).toHaveLength(10)
    expect(CATEGORIAS_CLUPIK.find((c) => c.carpeta === 'absoluto-masculino')).toMatchObject({ categoria: 'senior', genero: 'masculino' })
    expect(CATEGORIAS_CLUPIK.find((c) => c.carpeta === 'infantil-mixto')).toMatchObject({ categoria: 'infantil', genero: 'mixto' })
  })

  it('una carpeta con un nombre no válido se señala, sin inventar el grupo', async () => {
    const almacen = almacenClupikDePrueba({ [`${TEMPORADA_CLUPIK}/cadete-femenino/1fase/Grupo Oro/${MARCADOR_CARPETA}`]: '' })

    await expect(new ClupikAdapter(contexto(), new ClienteClupik(almacen)).listCompetitions('ADS Sierra')).rejects.toThrow(
      `La carpeta «${TEMPORADA_CLUPIK}/cadete-femenino/1fase/Grupo Oro» de Clupik no tiene un nombre válido`
    )
  })

  it('sin el organizador habilitado en la temporada no lista nada', async () => {
    const almacen = almacenClupikDePrueba()

    await expect(new ClupikAdapter(contexto(null), new ClienteClupik(almacen)).listCompetitions('ADS Sierra')).rejects.toThrow(
      'ADS Sierra no está habilitado como organizador de la temporada Temporada 2025/26'
    )
    expect(almacen.crearCarpeta).not.toHaveBeenCalled()
  })

  it('los equipos para elegir el propio salen de la clasificación, aunque falte el calendario', async () => {
    const [, clasificacion] = Object.entries(paginasGrupoOro())
    const { adaptador } = adaptadorDeGrupo(Object.fromEntries([clasificacion]))

    const equipos = await adaptador.listarEquiposExternos({ externalId: GRUPO_ORO, temporadaExterna: TEMPORADA_CLUPIK })

    expect(equipos).toHaveLength(10)
    expect(equipos).toContainEqual({ id: EQUIPO_COLLADO_A, nombre: 'COLLADO VILLALBA A' })
  })

  it('sin clasificación subida, lo dice', async () => {
    const { adaptador } = adaptadorDeGrupo({})

    await expect(adaptador.listarEquiposExternos({ externalId: GRUPO_ORO, temporadaExterna: TEMPORADA_CLUPIK })).rejects.toThrow('Falta la página de Clasificación')
  })
})

describe('ClupikAdapter: sin peticiones a Clupik', () => {
  it('ni el adaptador ni su cliente hacen fetch', () => {
    const dir = join(process.cwd(), 'lib/competiciones/proveedores')
    for (const archivo of ['ClupikAdapter.ts', 'ClienteClupik.ts', 'almacenClupik.ts', 'paginasClupik.ts']) {
      expect(readFileSync(join(dir, archivo), 'utf-8'), archivo).not.toMatch(/\bfetch\(/)
    }
  })
})
