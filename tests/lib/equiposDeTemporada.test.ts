import { describe, it, expect } from 'vitest'
import {
  etiquetaCortaGenero,
  filtrarEquipos,
  filtroCompeticionDe,
  ordenarPorCategoria,
  resumenEquipos,
  type EquipoTemporada,
} from '@/lib/temporadas/equiposDeTemporada'

function equipo(parcial: Partial<EquipoTemporada> & { nombre: string }): EquipoTemporada {
  return {
    id: parcial.nombre,
    tipoLiga: 'federado',
    categoria: 'infantil',
    genero: 'femenino',
    entrenadorPrincipalId: null,
    entrenadorPrincipal: null,
    entrenadorSecundario: null,
    competiciones: [],
    ...parcial,
  }
}

const COMPETICION = [{ id: 'c1', etiqueta: 'Liga' }]

describe('resumenEquipos (feature #753)', () => {
  it('cuenta totales, con competición y sin competición', () => {
    const equipos = [
      equipo({ nombre: 'A', competiciones: COMPETICION }),
      equipo({ nombre: 'B', competiciones: [...COMPETICION, { id: 'c2', etiqueta: 'Copa' }] }),
      equipo({ nombre: 'C' }),
    ]
    expect(resumenEquipos(equipos)).toEqual({ total: 3, conCompeticion: 2, sinCompeticion: 1 })
  })

  it('sin equipos, todo a cero', () => {
    expect(resumenEquipos([])).toEqual({ total: 0, conCompeticion: 0, sinCompeticion: 0 })
  })
})

describe('ordenarPorCategoria (feature #753)', () => {
  it('de mayor a menor categoría, después Masculino, Femenino, Mixto; sin categoría al final', () => {
    const equipos = [
      equipo({ nombre: 'Alevín F', categoria: 'alevin', genero: 'femenino' }),
      equipo({ nombre: 'Sin categoría', categoria: null }),
      equipo({ nombre: 'Senior F', categoria: 'senior', genero: 'femenino' }),
      equipo({ nombre: 'Infantil Mixto', categoria: 'infantil', genero: 'mixto' }),
      equipo({ nombre: 'Senior M', categoria: 'senior', genero: 'masculino' }),
      equipo({ nombre: 'Superliga 1', categoria: 'superliga1', genero: 'femenino' }),
    ]
    expect(ordenarPorCategoria(equipos).map((e) => e.nombre)).toEqual([
      'Superliga 1',
      'Senior M',
      'Senior F',
      'Infantil Mixto',
      'Alevín F',
      'Sin categoría',
    ])
  })

  it('no modifica la lista recibida', () => {
    const equipos = [equipo({ nombre: 'B', categoria: 'alevin' }), equipo({ nombre: 'A', categoria: 'senior' })]
    ordenarPorCategoria(equipos)
    expect(equipos.map((e) => e.nombre)).toEqual(['B', 'A'])
  })
})

describe('filtrarEquipos (feature #753)', () => {
  const equipos = [
    equipo({ nombre: 'Infantil femenino A', competiciones: COMPETICION }),
    equipo({ nombre: 'Cadete masculino', categoria: 'cadete', genero: 'masculino', tipoLiga: 'ads' }),
  ]
  const sinFiltros = { busqueda: '', tipoLiga: '', categoria: '', genero: '', competicion: '' as const }

  it('sin filtros, todos', () => {
    expect(filtrarEquipos(equipos, sinFiltros)).toHaveLength(2)
  })

  it('«sin competición» y «con competición»', () => {
    expect(filtrarEquipos(equipos, { ...sinFiltros, competicion: 'sin' }).map((e) => e.nombre)).toEqual(['Cadete masculino'])
    expect(filtrarEquipos(equipos, { ...sinFiltros, competicion: 'con' }).map((e) => e.nombre)).toEqual(['Infantil femenino A'])
  })

  it('por nombre (sin distinguir mayúsculas), tipo de liga, categoría y género', () => {
    expect(filtrarEquipos(equipos, { ...sinFiltros, busqueda: 'CADETE' })).toHaveLength(1)
    expect(filtrarEquipos(equipos, { ...sinFiltros, tipoLiga: 'ads' })).toHaveLength(1)
    expect(filtrarEquipos(equipos, { ...sinFiltros, categoria: 'infantil' })).toHaveLength(1)
    expect(filtrarEquipos(equipos, { ...sinFiltros, genero: 'masculino', competicion: 'con' })).toHaveLength(0)
  })

  it('filtroCompeticionDe solo acepta «con» y «sin» de la URL', () => {
    expect(filtroCompeticionDe('sin')).toBe('sin')
    expect(filtroCompeticionDe('con')).toBe('con')
    expect(filtroCompeticionDe('otro')).toBe('')
    expect(filtroCompeticionDe(undefined)).toBe('')
  })
})

describe('etiquetaCortaGenero', () => {
  it('M / F / Mixto, y — sin género', () => {
    expect(etiquetaCortaGenero('masculino')).toBe('M')
    expect(etiquetaCortaGenero('femenino')).toBe('F')
    expect(etiquetaCortaGenero('mixto')).toBe('Mixto')
    expect(etiquetaCortaGenero(null)).toBe('—')
  })
})
