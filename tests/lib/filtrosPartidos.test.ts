import { describe, it, expect } from 'vitest'
import { SIN_ENTRENADOR, TODOS, coincideFiltros, hrefPartidos, opcionesFiltrosPartidos } from '@/lib/partidos/filtrosPartidos'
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

  it('ignora los filtros que no están en idsFiltro (p. ej. «entrenador» fuera de Admin)', () => {
    const href = hrefPartidos({ ...base, valores: { ...SIN_FILTROS, entrenador: 'u1' }, cambios: {} })
    expect(href).not.toContain('entrenador')
  })
})

describe('opcionesFiltrosPartidos', () => {
  const args = { equipos: [{ id: 'e1', nombre: 'Infantil A' }], entrenadores: [{ id: 'u1', nombre: 'Marta' }], jornadas: ['1', '2'], filtros: SIN_FILTROS }

  it('«Entrenador» solo se ofrece a Admin', () => {
    expect(opcionesFiltrosPartidos({ ...args, esAdmin: false }).map((f) => f.id)).toEqual(['equipo', 'jornada', 'sede'])
    expect(opcionesFiltrosPartidos({ ...args, esAdmin: true }).map((f) => f.id)).toEqual(['equipo', 'jornada', 'sede', 'entrenador'])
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
