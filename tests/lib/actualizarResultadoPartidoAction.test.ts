import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO


// Techdebt #738: la sincronización guarda los escudos de los clubes que
// trae; con la federación simulada (JSON en vez de imagen) los marcaría
// "sin escudo" — también los de competiciones reales de la base local. Lo
// prueba tests/lib/escudosGuardados.test.ts.
vi.mock('@/lib/competiciones/escudosGuardados', () => ({ guardarEscudosQueFaltan: vi.fn(async () => {}) }))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())
// Feature #751: id del club de FMVB en la temporada activa (la de los
// equipos de prueba), en vez de la variable de entorno.
beforeAll(() => limpieza.organizador('fmvb', { clubId: '21' }))

// Issue #620: icono "Actualizar resultado" de "Hoy en el club". La
// sincronización en sí ya la cubre tests/lib/CompetitionService.test.ts;
// aquí solo qué partidos la admiten y la espera contra abusos. Ningún test
// debe llamar a la FMVB real: la URL base apunta a un host inexistente y
// su fetch responde siempre 503 — la sincronización falla, pero deja su
// fila en `historial_sincronizaciones_competicion`, que es lo que prueba
// que la acción llegó a delegar en ella.
const URL_BASE = 'https://fmvb.invalid/api/'

beforeEach(() => {
  process.env.FMVB_API_BASE_URL = URL_BASE
  const fetchOriginal = globalThis.fetch
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) =>
      url.toString().startsWith(URL_BASE) ? new Response('', { status: 503 }) : fetchOriginal(url, init)
    )
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.FMVB_API_BASE_URL
})

async function proveedorId(code: string): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', code).single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor '${code}' sembrado: ${error?.message}`)
  return data.id as string
}

type OpcionesPartido = {
  fechaHora?: string
  estado?: string
  origen?: 'manual' | 'sincronizado'
  proveedor?: string
}

/** Por defecto, un partido actualizable: sincronizado de FMVB, ya empezado (hoy a medianoche) y confirmado. */
async function crearPartido(opciones: OpcionesPartido = {}): Promise<{ partidoId: string; competicionId: string }> {
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const equipoId = limpieza.equipo(randomUUID())
  await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })

  const { data: competicion, error: errorCompeticion } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: await proveedorId(opciones.proveedor ?? 'fmvb'),
      external_id: randomUUID(),
      temporada_externa: '2025-2026',
    })
    .select('id')
    .single()
  if (errorCompeticion || !competicion) throw new Error(`No se pudo crear la competición: ${errorCompeticion?.message}`)
  const competicionId = limpieza.competicion(competicion.id as string)

  const { data: evento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: opciones.fechaHora ?? construirFechaHora(zona, hoy, '00:00') })
    .select('id')
    .single()
  const { data: partido, error } = await admin
    .from('partidos')
    .insert({
      evento_id: evento!.id,
      es_local: true,
      rival: 'Rival de prueba',
      estado: opciones.estado ?? 'confirmado',
      origen: opciones.origen ?? 'sincronizado',
      competicion_id: competicionId,
      external_id: randomUUID(),
    })
    .select('id')
    .single()
  if (error || !partido) throw new Error(`No se pudo crear el partido: ${error?.message}`)
  return { partidoId: partido.id as string, competicionId }
}

async function sincronizacionesDe(competicionId: string): Promise<number> {
  const { count } = await admin
    .from('historial_sincronizaciones_competicion')
    .select('id', { count: 'exact', head: true })
    .eq('competicion_id', competicionId)
  return count ?? 0
}

describe('actualizarResultadoPartidoAction', () => {
  it('un admin resincroniza la competición del partido, y una segunda vez seguida se rechaza por la espera de 5 minutos', async () => {
    const { partidoId, competicionId } = await crearPartido()

    const primera = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))
    expect(primera.ok).toBe(false)
    if (!primera.ok) expect(primera.error).toMatch(/no se ha podido sincronizar/i)
    expect(await sincronizacionesDe(competicionId)).toBe(1)

    const segunda = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))
    expect(segunda.ok).toBe(false)
    if (!segunda.ok) expect(segunda.error).toMatch(/menos de 5 minutos/i)
    expect(await sincronizacionesDe(competicionId)).toBe(1)
  })

  it('rechaza si la competición se sincronizó hace poco por otra vía (p. ej. el cron)', async () => {
    const { partidoId, competicionId } = await crearPartido()
    await admin
      .from('historial_sincronizaciones_competicion')
      .insert({ competicion_id: competicionId, proveedor_id: await proveedorId('fmvb'), resultado: 'exito' })

    const resultado = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/menos de 5 minutos/i)
    expect(await sincronizacionesDe(competicionId)).toBe(1)
  })

  it('un partido de un día anterior sin resultado también se puede actualizar (feature #632)', async () => {
    const { partidoId, competicionId } = await crearPartido({
      fechaHora: construirFechaHora(zona, sumarDias(fechaHoyEnZonaClub(zona).fechaISO, -1), '20:00'),
    })

    const resultado = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))
    // Pasa todas las comprobaciones y llega a sincronizar (sin red real en los tests, el proveedor falla).
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/no se ha podido sincronizar/i)
    expect(await sincronizacionesDe(competicionId)).toBe(1)
  })

  it('un entrenador (sin permiso de gestión deportiva) no puede', async () => {
    const { partidoId, competicionId } = await crearPartido()

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarResultadoPartidoAction(partidoId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    expect(await sincronizacionesDe(competicionId)).toBe(0)
  })

  it.each([
    ['un partido de alta manual', { origen: 'manual' as const }, /no se sincroniza/i],
    ['un partido de competición manual', { proveedor: 'manual' }, /no se sincroniza/i],
    ['un partido ya finalizado', { estado: 'finalizado' }, /finalizado o cancelado/i],
    ['un partido cancelado', { estado: 'cancelado' }, /finalizado o cancelado/i],
    ['un partido de hoy que aún no ha empezado', { fechaHora: new Date(Date.now() + 60 * 60 * 1000).toISOString() }, /ya ha empezado/i],
  ])('rechaza %s sin sincronizar nada', async (_caso, opciones, error) => {
    const { partidoId, competicionId } = await crearPartido(opciones)

    const resultado = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(error)
    expect(await sincronizacionesDe(competicionId)).toBe(0)
  })
})

// Feature #751: sin los datos del club del organizador en la temporada del
// equipo, el error lo explica y enlaza a esa temporada («Ir a la temporada»
// en «Hoy en el club» y Partidos). Al final del fichero: deshabilita FMVB en
// la temporada activa hasta la limpieza.
describe('actualizarResultadoPartidoAction sin los datos del organizador', () => {
  it('devuelve el motivo y el enlace a la temporada del equipo', async () => {
    await limpieza.organizador('fmvb', null)
    const { partidoId } = await crearPartido()
    const { data: activa } = await admin.from('temporadas').select('id, nombre').eq('activa', true).single()

    const resultado = await accionComo('admin', () => actualizarResultadoPartidoAction(partidoId))

    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.error).toContain(`FMVB no está habilitado como organizador de la temporada ${activa!.nombre}`)
    expect(resultado.enlace).toBe(`/admin/temporadas/${activa!.id}`)
  })
})
