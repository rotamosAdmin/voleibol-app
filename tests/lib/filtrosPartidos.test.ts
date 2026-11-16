import { describe, it, expect } from 'vitest'
import {
  SIN_ENTRENADOR,
  TODOS,
  coincideFiltros,
  coincideTipoLiga,
  hrefPartidos,
  opcionesFiltrosPartidos,
  tiposLigaDeUrl,
  tiposLigaDisponibles,
  tiposLigaPorDefecto,
} from '@/lib/partidos/filtrosPartidos'
import { INTERVALO_POR_DEFECTO } from '@/lib/partidos/intervaloPartidos'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'

const SIN_FILTROS = { equipo: TODOS, jornada: TODOS, sede: TODOS, entrenador: TODOS }

function partido(campos: Partial<PartidoAdmin>): PartidoAdmin {
  return { equipoId: 'e1', jornada: '3', esLocal: true, entrenadorId: 'u1', ...campos } as PartidoAdmin
}

describe('coincideFiltros', () => {
  it('sin filtros deja pasar cualquier partido', () => {
    expect(coincideFiltros(partido({}), SIN_FILTROS)).toBe(true)
  })

  it('filtra por equipo, jornada y sede', () => {
    expect(coincideFiltros(partido({}), { ...SIN_FILTROS, equipo: 'e2' })).toBe(false)
    expect(coincideFiltros(partido({}), { ...SIN_FILTROS, jornada: '4' })).toBe(false)
    expect(coincideFiltros(partido({ esLocal: true }), { ...SIN_FILTROS, sede: 'local' })).toBe(true)
    expect(coincideFiltros(partido({ esLocal: true }), { ...SIN_FILTROS, sede: 'visitante' })).toBe(false)
  })

  it('filtra por tipo de liga (feature #1088): un partido sin tipo se ve siempre y sin filtro de tipo no se filtra', () => {
    const ads = partido({ tipoLiga: 'ads' })
    expect(coincideFiltros(ads, { ...SIN_FILTROS, tipo: 'federado,nacional' })).toBe(false)
    expect(coincideFiltros(ads, { ...SIN_FILTROS, tipo: 'federado,ads' })).toBe(true)
    expect(coincideFiltros(partido({ tipoLiga: null }), { ...SIN_FILTROS, tipo: 'federado' })).toBe(true)
    expect(coincideFiltros(ads, SIN_FILTROS)).toBe(true)
  })

  it('coincideTipoLiga: la misma regla para los equipos del panel de clasificación', () => {
    expect(coincideTipoLiga('ads', { ...SIN_FILTROS, tipo: 'federado,nacional' })).toBe(false)
    expect(coincideTipoLiga('federado', { ...SIN_FILTROS, tipo: 'federado,nacional' })).toBe(true)
    expect(coincideTipoLiga(null, { ...SIN_FILTROS, tipo: 'federado' })).toBe(true)
    expect(coincideTipoLiga('ads', { ...SIN_FILTROS, equipo: 'e1', tipo: 'federado' })).toBe(true)
  })

  it('elegir un equipo concreto prevalece sobre el tipo de liga', () => {
    const ads = partido({ tipoLiga: 'ads', equipoId: 'e1' })
    expect(coincideFiltros(ads, { ...SIN_FILTROS, equipo: 'e1', tipo: 'federado' })).toBe(true)
    expect(coincideFiltros(ads, { ...SIN_FILTROS, equipo: 'e2', tipo: 'federado,ads' })).toBe(false)
  })

  it('un partido sin entrenador solo coincide con «sin asignar»', () => {
    const sinEntrenador = partido({ entrenadorId: null })
    expect(coincideFiltros(sinEntrenador, { ...SIN_FILTROS, entrenador: SIN_ENTRENADOR })).toBe(true)
    expect(coincideFiltros(sinEntrenador, { ...SIN_FILTROS, entrenador: 'u1' })).toBe(false)
  })
})

describe('hrefPartidos', () => {
  const base = { ruta: '/admin/partidos', intervalo: INTERVALO_POR_DEFECTO, idsFiltro: ['equipo', 'jornada', 'sede'], valores: SIN_FILTROS, jugados: false }

  it('sin nada que añadir es la ruta a secas', () => {
    expect(hrefPartidos({ ...base, cambios: {} })).toBe('/admin/partidos')
  })

  it('lleva el intervalo (si no es el de por defecto), el inicio, los filtros y «jugados»', () => {
    const href = hrefPartidos({
      ...base,
      valores: { ...SIN_FILTROS, equipo: 'e1', sede: 'local' },
      jugados: true,
      cambios: { intervalo: 'semana', inicio: '2026-10-19' },
    })
    const params = new URL(href, 'http://club').searchParams
    expect(params.get('intervalo')).toBe('semana')
    expect(params.get('inicio')).toBe('2026-10-19')
    expect(params.get('equipo')).toBe('e1')
    expect(params.get('sede')).toBe('local')
    expect(params.get('jornada')).toBeNull()
    expect(params.get('jugados')).toBe('mostrar')
  })

  it('no escribe el valor omitido (el tipo de entrada) y sí uno distinto; un filtro sin valor tampoco', () => {
    const omitidos = { tipo: 'federado,nacional' }
    const ids = [...base.idsFiltro, 'tipo']
    expect(hrefPartidos({ ...base, idsFiltro: ids, omitidos, valores: { ...SIN_FILTROS, tipo: 'federado,nacional' }, cambios: {} })).toBe('/admin/partidos')
    expect(hrefPartidos({ ...base, idsFiltro: ids, omitidos, valores: SIN_FILTROS, cambios: {} })).toBe('/admin/partidos')
    const params = new URL(hrefPartidos({ ...base, idsFiltro: ids, omitidos, valores: { ...SIN_FILTROS, tipo: 'federado,ads,nacional' }, cambios: {} }), 'http://club').searchParams
    expect(params.get('tipo')).toBe('federado,ads,nacional')
  })

  it('ignora los filtros que no están en idsFiltro (p. ej. «entrenador» fuera de Admin)', () => {
    const href = hrefPartidos({ ...base, valores: { ...SIN_FILTROS, entrenador: 'u1' }, cambios: {} })
    expect(href).not.toContain('entrenador')
  })
})

describe('tipos de liga (feature #1088)', () => {
  const equipo = (tipoLiga: string | null) => ({ id: 'e', nombre: 'E', tipoLiga })

  it('las opciones son los tipos de los equipos, en el orden de TIPOS_LIGA y sin repetir ni el vacío', () => {
    expect(tiposLigaDisponibles([equipo('nacional'), equipo('ads'), equipo(null), equipo('ads'), equipo('federado')])).toEqual(['federado', 'ads', 'nacional'])
  })

  it('de entrada, Federado y Nacional; sin ninguno de los dos, todos los tipos', () => {
    expect(tiposLigaPorDefecto(['federado', 'ads', 'nacional', 'adultos'])).toEqual(['federado', 'nacional'])
    expect(tiposLigaPorDefecto(['ads', 'adultos'])).toEqual(['ads', 'adultos'])
    expect(tiposLigaPorDefecto([])).toEqual([])
  })

  it('el parámetro de la URL se limita a los tipos que hay; sin ninguno válido, los de entrada', () => {
    const disponibles = ['federado', 'ads', 'nacional']
    expect(tiposLigaDeUrl('nacional,ads', disponibles)).toEqual(['ads', 'nacional'])
    expect(tiposLigaDeUrl('adultos,otro', disponibles)).toEqual(['federado', 'nacional'])
    expect(tiposLigaDeUrl(undefined, disponibles)).toEqual(['federado', 'nacional'])
    expect(tiposLigaDeUrl('', disponibles)).toEqual(['federado', 'nacional'])
  })
})

describe('opcionesFiltrosPartidos', () => {
  const args = { equipos: [{ id: 'e1', nombre: 'Infantil A', tipoLiga: null }], entrenadores: [{ id: 'u1', nombre: 'Marta' }], jornadas: ['1', '2'], filtros: SIN_FILTROS }

  it('«Entrenador» solo se ofrece a Admin', () => {
    expect(opcionesFiltrosPartidos({ ...args, esAdmin: false }).map((f) => f.id)).toEqual(['equipo', 'jornada', 'sede'])
    expect(opcionesFiltrosPartidos({ ...args, esAdmin: true }).map((f) => f.id)).toEqual(['equipo', 'jornada', 'sede', 'entrenador'])
  })

  it('«Tipo de liga» es de selección múltiple y solo se ofrece con más de un tipo entre los equipos', () => {
    expect(opcionesFiltrosPartidos({ ...args, esAdmin: false }).some((f) => f.id === 'tipo')).toBe(false)
    const dosTipos = [{ id: 'e1', nombre: 'A', tipoLiga: 'federado' }, { id: 'e2', nombre: 'B', tipoLiga: 'ads' }]
    expect(opcionesFiltrosPartidos({ ...args, equipos: [dosTipos[0]], esAdmin: false }).some((f) => f.id === 'tipo')).toBe(false)

    const filtros = opcionesFiltrosPartidos({ ...args, equipos: dosTipos, esAdmin: true })
    expect(filtros.map((f) => f.id)).toEqual(['tipo', 'equipo', 'jornada', 'sede', 'entrenador'])
    expect(filtros.find((f) => f.id === 'tipo')).toEqual({
      id: 'tipo',
      etiqueta: 'Tipo de liga',
      multiple: true,
      opciones: [{ value: 'federado', label: 'Federado' }, { value: 'ads', label: 'ADS' }],
    })
  })

  it('un equipo de la URL que ya no está en la lista se conserva como «Equipo seleccionado»', () => {
    const filtros = opcionesFiltrosPartidos({ ...args, filtros: { ...SIN_FILTROS, equipo: 'e9' }, esAdmin: false })
    expect(filtros[0].opciones.at(-1)).toEqual({ value: 'e9', label: 'Equipo seleccionado' })
  })

  it('«Sin asignar» no se duplica como entrenador seleccionado', () => {
    const filtros = opcionesFiltrosPartidos({ ...args, filtros: { ...SIN_FILTROS, entrenador: SIN_ENTRENADOR }, esAdmin: true })
    const entrenador = filtros.find((f) => f.id === 'entrenador')!
    expect(entrenador.opciones.filter((o) => o.value === SIN_ENTRENADOR)).toHaveLength(1)
    expect(entrenador.opciones.some((o) => o.label === 'Entrenador seleccionado')).toBe(false)
  })
})
