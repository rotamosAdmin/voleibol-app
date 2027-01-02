import { describe, it, expect } from 'vitest'
import type { PoolClient } from 'pg'
import { accionesMarcador, puedeTenerMarcador, type PartidoConMarcador } from '@/lib/marcador/plazos'
import { equiposParaMarcador, obtenerContextoMarcador } from '@/lib/marcador/partido'

// Feature #1109: cuándo se ofrece anotar o seguir un partido y qué se envía al marcador.

const INICIO = new Date('2026-12-29T18:00:00Z')
const aLos = (minutos: number) => new Date(INICIO.getTime() + minutos * 60_000)
const PARTIDO: PartidoConMarcador = { id: 'p1', estado: 'confirmado', fechaHora: INICIO, rival: 'Leganés' }
const NADA = { anotar: null, seguir: false }

describe('accionesMarcador', () => {
  it.each([
    [-61, null],
    [-60, 'empezar'],
    [120, 'empezar'],
    [240, 'empezar'],
    [241, null],
  ])('sin empezar, a los %i minutos del inicio: %s', (minutos, anotar) => {
    expect(accionesMarcador(PARTIDO, 'anotar', 'sin_empezar', aLos(minutos))).toEqual({ anotar, seguir: false })
  })

  it('en juego, se sigue y se releva hasta las 24 horas', () => {
    expect(accionesMarcador(PARTIDO, 'anotar', 'en_juego', aLos(24 * 60))).toEqual({ anotar: 'relevo', seguir: true })
    expect(accionesMarcador(PARTIDO, 'anotar', 'en_juego', aLos(24 * 60 + 1))).toEqual(NADA)
  })

  it('un deportista solo sigue, y quien no es del equipo, nada', () => {
    expect(accionesMarcador(PARTIDO, 'seguir', 'sin_empezar', aLos(0))).toEqual(NADA)
    expect(accionesMarcador(PARTIDO, 'seguir', 'en_juego', aLos(0))).toEqual({ anotar: null, seguir: true })
    expect(accionesMarcador(PARTIDO, null, 'en_juego', aLos(0))).toEqual(NADA)
  })

  it('finalizado: no se empieza ni se releva, pero se sigue a quien lo estaba anotando', () => {
    const finalizado = { ...PARTIDO, estado: 'finalizado' }
    expect(accionesMarcador(finalizado, 'anotar', 'sin_empezar', aLos(120))).toEqual(NADA)
    expect(accionesMarcador(finalizado, 'anotar', 'en_juego', aLos(120))).toEqual({ anotar: null, seguir: true })
  })

  it('terminado de anotar: nada', () => {
    expect(accionesMarcador(PARTIDO, 'anotar', 'terminado', aLos(120))).toEqual(NADA)
  })

  it.each([
    ['cancelado', { estado: 'cancelado' }],
    ['aplazado', { estado: 'aplazado' }],
    ['por confirmar', { fechaPorConfirmar: true }],
    ['descanso', { rival: 'DESCANSA' }],
  ])('%s: nada, ni siquiera en juego', (_, cambio) => {
    const partido = { ...PARTIDO, ...cambio }
    expect(puedeTenerMarcador(partido, aLos(0))).toBe(false)
    expect(accionesMarcador(partido, 'anotar', 'en_juego', aLos(0))).toEqual(NADA)
  })
})

const FILA = {
  id: 'a',
  rival: 'Leganés',
  es_local: true,
  estado: 'confirmado',
  fecha_por_confirmar: false,
  fecha_hora: INICIO.toISOString(),
  equipo_nombre: 'Cadete Negro',
  competicion_id: null as string | null,
  sets_por_partido: null as number | null,
  derbi_clave: null as string | null,
  relacion: 'anotar' as string | null,
  club_escudo_url: null as string | null,
  rival_escudo_url: null as string | null,
}

const ALMACEN = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public`
const ESCUDO_CLUB = `${ALMACEN}/club/escudo-1.png`
const ESCUDO_RIVAL = `${ALMACEN}/escudos/fmvb/42.png`

/** Cliente que devuelve cada lista de filas, en orden, a cada consulta. */
function clienteCon(...respuestas: object[][]): PoolClient {
  return { query: async () => ({ rows: respuestas.shift() ?? [] }) } as unknown as PoolClient
}

describe('obtenerContextoMarcador', () => {
  it('de visitante, el rival es el local y el color va en nuestro equipo', async () => {
    const contexto = (await obtenerContextoMarcador(clienteCon([{ ...FILA, es_local: false }]), 'a'))!
    expect(equiposParaMarcador(contexto.equipos, '#0F5A2A')).toEqual({ A: { name: 'Leganés' }, B: { name: 'Cadete Negro', color: '#0f5a2a' } })
  })

  it.each([
    [null, null, 5],
    ['c1', 3, 3],
    ['c1', 5, 5],
    ['c1', null, 'friendly'],
  ])('competición %s con %s sets: %s', async (competicion_id, sets_por_partido, bestOf) => {
    const contexto = await obtenerContextoMarcador(clienteCon([{ ...FILA, competicion_id, sets_por_partido }]), 'a')
    expect(contexto?.bestOf).toBe(bestOf)
  })

  it('un derbi es un solo marcador, con los dos equipos del club y lo mejor de las dos filas', async () => {
    const clave = 'prov:10'
    const visitante = { ...FILA, id: 'b', es_local: false, equipo_nombre: 'Cadete Verde', rival: 'Negro', derbi_clave: clave, relacion: 'seguir' }
    const local = { ...FILA, rival: 'Verde', derbi_clave: clave, estado: 'finalizado', relacion: null }
    const copias = [local, visitante].map((c) => ({ clave, rival: c.rival, club_id_externo: null, rival_club_id_externo: null }))

    const contexto = (await obtenerContextoMarcador(clienteCon([visitante], copias, [local, visitante]), 'b'))!

    expect(contexto.partidoIds).toEqual(['a', 'b'])
    expect(contexto.relacion).toBe('seguir')
    expect(contexto.partido.estado).toBe('finalizado')
    expect(equiposParaMarcador(contexto.equipos, '#0F5A2A')).toEqual({ A: { name: 'Cadete Negro', color: '#0f5a2a' }, B: { name: 'Cadete Verde' } })
  })

  it.each([
    ['en casa', true, 'A', 'B'],
    ['fuera', false, 'B', 'A'],
  ] as const)('%s, cada equipo lleva su escudo', async (_, es_local, propio, rival) => {
    const fila = { ...FILA, es_local, club_escudo_url: ESCUDO_CLUB, rival_escudo_url: ESCUDO_RIVAL }
    const equipos = equiposParaMarcador((await obtenerContextoMarcador(clienteCon([fila]), 'a'))!.equipos, '#0F5A2A')
    expect(equipos[propio].logoUrl).toBe(ESCUDO_CLUB)
    expect(equipos[rival].logoUrl).toBe(ESCUDO_RIVAL)
  })

  it.each([
    ['el escudo inicial', '/escudo.png'],
    ['sin escudo', null],
    ['de otro almacenamiento', 'https://otro.example/storage/v1/object/public/club/escudo.png'],
    ['demasiado larga', `${ALMACEN}/club/${'a'.repeat(500)}.png`],
  ])('%s no se envía', async (_, url) => {
    const fila = { ...FILA, club_escudo_url: url, rival_escudo_url: null }
    const equipos = equiposParaMarcador((await obtenerContextoMarcador(clienteCon([fila]), 'a'))!.equipos, '#0F5A2A')
    expect(equipos.A).not.toHaveProperty('logoUrl')
    expect(equipos.B).not.toHaveProperty('logoUrl')
  })

  it('en un derbi, los dos llevan el del club', async () => {
    const clave = 'prov:10'
    const local = { ...FILA, rival: 'Verde', derbi_clave: clave, club_escudo_url: ESCUDO_CLUB, rival_escudo_url: ESCUDO_RIVAL }
    const visitante = { ...local, id: 'b', es_local: false, equipo_nombre: 'Cadete Verde', rival: 'Negro' }
    const copias = [local, visitante].map((c) => ({ clave, rival: c.rival, club_id_externo: null, rival_club_id_externo: null }))

    const contexto = (await obtenerContextoMarcador(clienteCon([local], copias, [local, visitante]), 'a'))!
    const equipos = equiposParaMarcador(contexto.equipos, '#0F5A2A')

    expect([equipos.A.logoUrl, equipos.B.logoUrl]).toEqual([ESCUDO_CLUB, ESCUDO_CLUB])
  })

  it('un partido que no existe es null', async () => {
    expect(await obtenerContextoMarcador(clienteCon([]), 'a')).toBeNull()
  })
})
