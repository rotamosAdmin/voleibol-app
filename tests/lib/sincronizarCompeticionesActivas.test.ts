import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sincronizarCompeticionesActivas, sincronizarCompeticionesDeTemporada } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { guardarEscudosQueFaltan } from '@/lib/competiciones/escudosGuardados'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza, marcaDeTiempoBD, borrarSincronizacionesDesde, guardarEstadoCompeticiones } from '../setup/limpiezaDatosPrueba'


// Techdebt #738: la sincronización guarda los escudos de los clubes que
// trae; con la federación simulada (JSON en vez de imagen) los marcaría
// "sin escudo" — también los de competiciones reales de la base local. Lo
// prueba tests/lib/escudosGuardados.test.ts.
vi.mock('@/lib/competiciones/escudosGuardados', () => ({ guardarEscudosQueFaltan: vi.fn(async () => {}) }))

const limpieza = registroDeLimpieza()
// Feature #637: la sincronización recorre todas las competiciones activas,
// también las que no son de prueba — su historial no cae con las de prueba,
// y su estado de sincronización hay que devolverlo como estaba.
let inicioFichero: string
let restaurarCompeticiones: () => Promise<void>
beforeAll(async () => {
  inicioFichero = await marcaDeTiempoBD()
  restaurarCompeticiones = await guardarEstadoCompeticiones()
})
afterAll(async () => {
  await limpieza.limpiar()
  await borrarSincronizacionesDesde(inicioFichero)
  await restaurarCompeticiones()
})

// Mismo mock que tests/lib/FMVBAdapter.test.ts: la única forma de que una
// competición del proveedor 'fmvb' sincronice de verdad en un test sin
// llamar a intranet.fmvoley.com.
const URL_BASE = 'https://intranet.fmvoley.com/api/'
const CLUB_ID = '21'

// Solo se sustituye el fetch contra intranet.fmvoley.com — el resto (las
// llamadas de `admin.from(...)` al PostgREST local, usadas por este propio
// test para verificar el resultado) sigue yendo al fetch real, o de lo
// contrario también quedaría interceptado y roto.
function mockFetchFMVB(respuestas: Record<string, unknown>) {
  const fetchOriginal = globalThis.fetch
  const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const urlObj = new URL(url.toString())
    if (!urlObj.href.startsWith(URL_BASE)) return fetchOriginal(url, init)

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

// Feature #1062: Clupik, con las páginas guardadas de tests/fixtures/clupik/
// (nunca se pide nada a clupik.pro). Se encadena con el mock de FMVB: lo que
// no es de Clupik sigue al fetch anterior.
const GRUPO_CLUPIK = '1323938-3675096'
const EQUIPO_CLUPIK = '15686520' // COLLADO VILLALBA A
function mockFetchClupik() {
  const fixture = (nombre: string) => readFileSync(join(process.cwd(), 'tests/fixtures/clupik', nombre), 'utf-8')
  const paginas: Record<string, string> = {
    'https://clupik.pro/es/tournament/1323938/calendar/3675096/all': fixture('calendario-oro.html'),
    'https://clupik.pro/es/tournament/1323938/ranking/3675096': fixture('clasificacion-oro.html'),
  }
  const fetchAnterior = globalThis.fetch
  const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (!url.toString().startsWith('https://clupik.pro/')) return fetchAnterior(url, init)
    const pagina = paginas[url.toString()]
    if (pagina === undefined) throw new Error(`Mock de fetch sin página de Clupik para: ${url}`)
    return new Response(pagina, { status: 200, headers: { 'Content-Type': 'text/html' } })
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

async function obtenerProveedorId(code: string): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', code).single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor '${code}' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearEquipoDePrueba(temporadaId?: string): Promise<string> {
  const id = randomUUID()
  const fila: Record<string, unknown> = { id, nombre: `Equipo de prueba ${id}` }
  if (temporadaId) fila.temporada_id = temporadaId
  const { error } = await admin.from('equipos').insert(fila)
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  limpieza.equipo(id)
  return id
}

async function crearTemporadaAbiertaDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('temporadas').insert({
    id,
    nombre: `Temporada abierta de prueba ${id}`,
    fecha_inicio: '2030-09-01',
    fecha_fin: '2031-06-30',
    activa: false,
  })
  if (error) throw new Error(`No se pudo crear la temporada de prueba: ${error.message}`)
  limpieza.temporada(id)
  return id
}

async function crearTemporadaCerradaDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('temporadas').insert({
    id,
    nombre: `Temporada cerrada de prueba ${id}`,
    fecha_inicio: '2000-09-01',
    fecha_fin: '2001-06-30',
    activa: false,
    cerrada: true,
    cerrada_en: new Date().toISOString(),
  })
  if (error) throw new Error(`No se pudo crear la temporada de prueba: ${error.message}`)
  limpieza.temporada(id)
  return id
}

async function crearCompeticionDePrueba(
  equipoId: string,
  proveedorId: string,
  externalId: string,
  extra: Record<string, unknown> = {}
): Promise<string> {
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: externalId, temporada_externa: '2025-2026', ...extra })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

describe('sincronizarCompeticionesActivas', () => {
  it('sincroniza solo las competiciones con proveedor real y activo y temporada del equipo abierta', async () => {
    const proveedorManualId = await obtenerProveedorId('manual')
    const proveedorFmvbId = await obtenerProveedorId('fmvb')

    // Feature #751: el id del club sale de la temporada (la activa, la de
    // los equipos sin temporada explícita), no de una variable de entorno.
    await limpieza.organizador('fmvb', { clubId: CLUB_ID })
    const equipoAbierto = await crearEquipoDePrueba()
    const temporadaCerrada = await crearTemporadaCerradaDePrueba()
    const equipoTemporadaCerrada = await crearEquipoDePrueba(temporadaCerrada)

    const idProveedorInactivo = randomUUID()
    const { error: errorProveedorInactivo } = await admin.from('proveedores_competicion').insert({
      id: idProveedorInactivo,
      code: `prueba-inactivo-${idProveedorInactivo}`,
      nombre: 'Proveedor de prueba inactivo',
      tipo: 'federacion',
      adaptador: 'fmvb',
      activo: false,
    })
    if (errorProveedorInactivo) {
      throw new Error(`No se pudo crear el proveedor de prueba: ${errorProveedorInactivo.message}`)
    }

    try {
      const externalIdIncluida = `grp-${randomUUID()}`
      const competicionManual = await crearCompeticionDePrueba(equipoAbierto, proveedorManualId, `grp-${randomUUID()}`)
      const competicionTemporadaCerrada = await crearCompeticionDePrueba(equipoTemporadaCerrada, proveedorFmvbId, `grp-${randomUUID()}`)
      const competicionProveedorInactivo = await crearCompeticionDePrueba(equipoAbierto, idProveedorInactivo, `grp-${randomUUID()}`)
      const competicionIncluida = await crearCompeticionDePrueba(equipoAbierto, proveedorFmvbId, externalIdIncluida)
      // Feature #764: pasada su fecha de fin ya no se sincroniza.
      const competicionTerminada = await crearCompeticionDePrueba(equipoAbierto, proveedorFmvbId, `grp-${randomUUID()}`, { fecha_fin: '2020-01-31' })

      mockFetchFMVB({
        [`competiciones/getJornadasGrupo?grupoId=${externalIdIncluida}`]: [],
        [`competiciones/getClasificacionGrupo?grupoId=${externalIdIncluida}`]: [],
      })

      const resultados = await sincronizarCompeticionesActivas()
      const idsResultado = resultados.map((r) => r.competicionId)

      expect(idsResultado).toContain(competicionIncluida)
      expect(idsResultado).not.toContain(competicionManual)
      expect(idsResultado).not.toContain(competicionTemporadaCerrada)
      expect(idsResultado).not.toContain(competicionProveedorInactivo)
      expect(idsResultado).not.toContain(competicionTerminada)

      const resultadoIncluida = resultados.find((r) => r.competicionId === competicionIncluida)
      expect(resultadoIncluida?.resultado.ok).toBe(true)

      const { data: filaTrasSync } = await admin.from('competiciones').select('estado_sync').eq('id', competicionIncluida).single()
      expect(filaTrasSync?.estado_sync).toBe('sincronizado')
      // Techdebt #738: tras sincronizar, guarda los escudos que falten.
      expect(guardarEscudosQueFaltan).toHaveBeenCalledWith(expect.any(Function), 'fmvb', [])
    } finally {
      // Feature #637: competiciones.proveedor_id es ON DELETE RESTRICT — sin
      // borrar antes la competición del proveedor, este DELETE fallaba (y
      // supabase-js no lanza) y el proveedor de prueba se quedaba para siempre.
      await admin.from('competiciones').delete().eq('proveedor_id', idProveedorInactivo)
      const { error } = await admin.from('proveedores_competicion').delete().eq('id', idProveedorInactivo)
      if (error) throw new Error(`No se pudo borrar el proveedor de prueba: ${error.message}`)
    }
  })
})

// Feature #1062: las de Clupik se sincronizan aparte, a las 16:00.
describe('sincronizarCompeticionesActivas por grupo', () => {
  it('la diaria deja fuera las de Clupik, y la de Clupik solo sincroniza esas', async () => {
    const proveedorFmvbId = await obtenerProveedorId('fmvb')
    const proveedorClupikId = await obtenerProveedorId('clupik-ads-sierra')
    await limpieza.organizador('fmvb', { clubId: CLUB_ID })
    const equipo = await crearEquipoDePrueba()
    const externalIdFmvb = `grp-${randomUUID()}`
    const competicionFmvb = await crearCompeticionDePrueba(equipo, proveedorFmvbId, externalIdFmvb)
    const competicionClupik = await crearCompeticionDePrueba(equipo, proveedorClupikId, GRUPO_CLUPIK, {
      temporada_externa: '8670',
      equipo_externo: EQUIPO_CLUPIK,
      sets_por_partido: 3,
    })
    mockFetchFMVB({
      [`competiciones/getJornadasGrupo?grupoId=${externalIdFmvb}`]: [],
      [`competiciones/getClasificacionGrupo?grupoId=${externalIdFmvb}`]: [],
    })
    const fetchClupik = mockFetchClupik()

    const generales = (await sincronizarCompeticionesActivas()).map((r) => r.competicionId)
    expect(generales).toContain(competicionFmvb)
    expect(generales).not.toContain(competicionClupik)
    expect(fetchClupik.mock.calls.some(([url]) => url.toString().startsWith('https://clupik.pro/'))).toBe(false)

    const deClupik = await sincronizarCompeticionesActivas('clupik')
    expect(deClupik.map((r) => r.competicionId)).toContain(competicionClupik)
    expect(deClupik.map((r) => r.competicionId)).not.toContain(competicionFmvb)
    expect(deClupik.find((r) => r.competicionId === competicionClupik)?.resultado).toEqual({ ok: true })

    // Las 9 jornadas de COLLADO VILLALBA A (la 1.ª, ALPEDRETE A 2-1, de visitante) y la clasificación del grupo.
    const { data: partidos } = await admin.from('partidos').select('external_id, rival, es_local, estado, sets_favor, sets_contra').eq('competicion_id', competicionClupik)
    expect(partidos).toHaveLength(9)
    expect(partidos).toContainEqual({ external_id: '144255507', rival: 'ALPEDRETE A', es_local: false, estado: 'finalizado', sets_favor: 1, sets_contra: 2 })
    // A 3 sets, un 2-1 es un resultado válido: ningún partido queda como acta irregular.
    expect(partidos!.every((p) => p.estado === 'finalizado')).toBe(true)
    const { count: partidosDelGrupo } = await admin.from('partidos_competicion').select('*', { count: 'exact', head: true }).eq('competicion_id', competicionClupik)
    expect(partidosDelGrupo).toBe(45)
    const { data: propia } = await admin.from('clasificaciones').select('equipo_nombre, posicion').eq('competicion_id', competicionClupik).eq('equipo_id', equipo)
    expect(propia).toEqual([{ equipo_nombre: 'COLLADO VILLALBA A', posicion: 7 }])
    expect(guardarEscudosQueFaltan).toHaveBeenCalledWith(expect.any(Function), 'clupik-ads-sierra', expect.arrayContaining(['AaTvLwpRmWhk', 'AaOMOlymyDUY']))
  })
})

// Issue #494 (épica #486): botón "Actualizar todo" del listado de competiciones (`CompeticionesExplorer`, #754)
// — misma lógica de sincronización que el cron (#491), pero limitada a una
// temporada concreta en vez de a todas las abiertas.
describe('sincronizarCompeticionesDeTemporada', () => {
  it('sincroniza solo las competiciones de proveedor no manual y activo de la temporada indicada', async () => {
    const proveedorManualId = await obtenerProveedorId('manual')
    const proveedorFmvbId = await obtenerProveedorId('fmvb')

    const temporadaObjetivo = await crearTemporadaAbiertaDePrueba()
    await limpieza.organizador('fmvb', { clubId: CLUB_ID }, temporadaObjetivo)
    const equipoObjetivo = await crearEquipoDePrueba(temporadaObjetivo)

    const otraTemporada = await crearTemporadaAbiertaDePrueba()
    const equipoOtraTemporada = await crearEquipoDePrueba(otraTemporada)

    const externalIdIncluida = `grp-${randomUUID()}`
    const competicionManual = await crearCompeticionDePrueba(equipoObjetivo, proveedorManualId, `grp-${randomUUID()}`)
    const competicionOtraTemporada = await crearCompeticionDePrueba(equipoOtraTemporada, proveedorFmvbId, `grp-${randomUUID()}`)
    const competicionIncluida = await crearCompeticionDePrueba(equipoObjetivo, proveedorFmvbId, externalIdIncluida)
    const competicionTerminada = await crearCompeticionDePrueba(equipoObjetivo, proveedorFmvbId, `grp-${randomUUID()}`, { fecha_fin: '2020-01-31' })
    // Feature #1062: «Actualizar todo» también incluye las de Clupik.
    const competicionClupik = await crearCompeticionDePrueba(equipoObjetivo, await obtenerProveedorId('clupik-ads-sierra'), GRUPO_CLUPIK, {
      equipo_externo: EQUIPO_CLUPIK,
      sets_por_partido: 3,
    })

    mockFetchFMVB({
      [`competiciones/getJornadasGrupo?grupoId=${externalIdIncluida}`]: [],
      [`competiciones/getClasificacionGrupo?grupoId=${externalIdIncluida}`]: [],
    })
    mockFetchClupik()

    const resultados = await sincronizarCompeticionesDeTemporada(temporadaObjetivo)
    const idsResultado = resultados.map((r) => r.competicionId)

    expect(idsResultado).toContain(competicionIncluida)
    expect(resultados.find((r) => r.competicionId === competicionClupik)?.resultado).toEqual({ ok: true })
    expect(idsResultado).not.toContain(competicionManual)
    expect(idsResultado).not.toContain(competicionOtraTemporada)
    expect(idsResultado).not.toContain(competicionTerminada)

    const resultadoIncluida = resultados.find((r) => r.competicionId === competicionIncluida)
    expect(resultadoIncluida?.resultado.ok).toBe(true)

    const { data: filaTrasSync } = await admin.from('competiciones').select('estado_sync').eq('id', competicionIncluida).single()
    expect(filaTrasSync?.estado_sync).toBe('sincronizado')
  })
})

// Feature #751: sin los datos del club del organizador en la temporada, la
// sincronización falla con un mensaje para el administrador (sin variables
// de entorno) y lo deja en ultimo_error, como cualquier otro fallo.
describe('sincronización sin los datos del organizador en la temporada', () => {
  it('guarda en ultimo_error qué falta y en qué temporada', async () => {
    const proveedorFmvbId = await obtenerProveedorId('fmvb')
    const temporada = await crearTemporadaAbiertaDePrueba()
    await limpieza.organizador('fmvb', { clubId: '' }, temporada)
    const equipo = await crearEquipoDePrueba(temporada)
    const competicion = await crearCompeticionDePrueba(equipo, proveedorFmvbId, `grp-${randomUUID()}`)
    mockFetchFMVB({})

    const resultados = await sincronizarCompeticionesDeTemporada(temporada)

    const resultado = resultados.find((r) => r.competicionId === competicion)?.resultado
    expect(resultado?.ok).toBe(false)
    const { data: fila } = await admin.from('competiciones').select('estado_sync, ultimo_error').eq('id', competicion).single()
    expect(fila?.estado_sync).toBe('error')
    expect(fila?.ultimo_error).toContain('Configura «Id del club en FMVB» para la temporada Temporada abierta de prueba')
    expect(fila?.ultimo_error).not.toMatch(/FMVB_CLUB_ID|variable de entorno/)
  })

  it('con el organizador sin habilitar en la temporada, pide habilitarlo', async () => {
    const proveedorFmvbId = await obtenerProveedorId('fmvb')
    const temporada = await crearTemporadaAbiertaDePrueba()
    const equipo = await crearEquipoDePrueba(temporada)
    const competicion = await crearCompeticionDePrueba(equipo, proveedorFmvbId, `grp-${randomUUID()}`)
    mockFetchFMVB({})

    await sincronizarCompeticionesDeTemporada(temporada)

    const { data: fila } = await admin.from('competiciones').select('ultimo_error').eq('id', competicion).single()
    expect(fila?.ultimo_error).toContain('no está habilitado como organizador de la temporada')
  })
})
