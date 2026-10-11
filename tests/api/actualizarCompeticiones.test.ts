import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/actualizar-competiciones/route'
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
  // Feature #751: id del club de FMVB en la temporada activa (la de los
  // equipos de prueba), en vez de la variable de entorno.
  await limpieza.organizador('fmvb', { clubId: CLUB_ID })
})
afterAll(async () => {
  await limpieza.limpiar()
  await borrarSincronizacionesDesde(inicioFichero)
  await restaurarCompeticiones()
})

const SECRETO = 'secreto-de-prueba'
const URL_BASE = 'https://intranet.fmvoley.com/api/'
const CLUB_ID = '21'

function peticion(cabeceraAuth: string | null) {
  const headers = new Headers()
  if (cabeceraAuth !== null) headers.set('authorization', cabeceraAuth)
  return new Request('http://localhost/api/actualizar-competiciones', { method: 'POST', headers })
}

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

beforeEach(() => {
  process.env.CRON_SECRET = SECRETO
  process.env.FMVB_API_BASE_URL = URL_BASE
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.CRON_SECRET
  delete process.env.FMVB_API_BASE_URL
})

describe('POST /api/actualizar-competiciones', () => {
  it('rechaza la petición si falta la cabecera Authorization', async () => {
    const response = await POST(peticion(null))
    expect(response.status).toBe(401)
  })

  it('rechaza la petición si el secreto no coincide', async () => {
    const response = await POST(peticion('Bearer secreto-incorrecto'))
    expect(response.status).toBe(401)
  })

  it('rechaza la petición si CRON_SECRET no está configurado en el servidor', async () => {
    delete process.env.CRON_SECRET
    const response = await POST(peticion(`Bearer ${SECRETO}`))
    expect(response.status).toBe(401)
  })

  it('con el secreto correcto, sincroniza las competiciones activas y responde ok', async () => {
    const { data: proveedorFmvb, error: errorProveedor } = await admin
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'fmvb')
      .single()
    if (errorProveedor || !proveedorFmvb) throw new Error(`No se pudo obtener el proveedor 'fmvb' sembrado: ${errorProveedor?.message}`)

    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const externalId = `grp-${randomUUID()}`
    const { data: competicion, error: errorCompeticion } = await admin
      .from('competiciones')
      .insert({ equipo_id: equipoId, proveedor_id: proveedorFmvb.id as string, external_id: externalId, temporada_externa: '2025-2026' })
      .select('id')
      .single()
    if (errorCompeticion || !competicion) throw new Error(`No se pudo crear la competición de prueba: ${errorCompeticion?.message}`)
    limpieza.competicion(competicion.id as string)

    mockFetchFMVB({
      [`competiciones/getJornadasGrupo?grupoId=${externalId}`]: [],
      [`competiciones/getClasificacionGrupo?grupoId=${externalId}`]: [],
    })

    const response = await POST(peticion(`Bearer ${SECRETO}`))
    expect(response.status).toBe(200)
    const cuerpo = await response.json()
    expect(cuerpo.ok).toBe(true)
    expect(typeof cuerpo.sincronizadas).toBe('number')
    expect(cuerpo.sincronizadas).toBeGreaterThanOrEqual(1)

    const { data: filaTrasSync } = await admin.from('competiciones').select('estado_sync').eq('id', competicion.id as string).single()
    expect(filaTrasSync?.estado_sync).toBe('sincronizado')
  })
})
