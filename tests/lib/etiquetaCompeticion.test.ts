import { describe, it, expect } from 'vitest'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'

// Issue #359: nombre si lo hay, si no categoría/género/división/grupo.
// Issue #513: tipoCompeticion antepuesto cuando lo hay, incluso con nombre
// propio — si no, dos competiciones de tipos distintos (p. ej. "Federadas"
// y "Copa CAM" en FMVB) vuelven a ser indistinguibles en cuanto alguien les
// pone un nombre.
describe('etiquetaCompeticion (issue #359, issue #513)', () => {
  it('sin tipoCompeticion, usa el nombre si lo hay', () => {
    expect(
      etiquetaCompeticion({ nombre: 'Liga Manual', categoria: 'Infantil', genero: 'Femenino', division: null, grupo: null })
    ).toBe('Liga Manual')
  })

  it('sin tipoCompeticion ni nombre, usa categoría/género/división/grupo', () => {
    expect(
      etiquetaCompeticion({ nombre: null, categoria: 'Infantil', genero: 'Femenino', division: 'Primera', grupo: '3' })
    ).toBe('Infantil · Femenino · Primera · 3')
  })

  it('sin ningún dato, cae a "Sin datos"', () => {
    expect(etiquetaCompeticion({ nombre: null, categoria: null, genero: null, division: null, grupo: null })).toBe('Sin datos')
  })

  it('con tipoCompeticion, lo antepone a la combinación categoría/género/división/grupo', () => {
    expect(
      etiquetaCompeticion({
        nombre: null,
        categoria: 'Superliga 2',
        genero: 'Masculino',
        division: null,
        grupo: 'P6',
        tipoCompeticion: 'Copa CAM',
      })
    ).toBe('Copa CAM · Superliga 2 · Masculino · P6')
  })

  it('con tipoCompeticion y nombre propio, antepone igualmente el tipo', () => {
    expect(
      etiquetaCompeticion({
        nombre: 'Fase final',
        categoria: 'Superliga 2',
        genero: 'Masculino',
        division: null,
        grupo: 'P6',
        tipoCompeticion: 'Copa CAM',
      })
    ).toBe('Copa CAM · Fase final')
  })

  it('con tipoCompeticion null, se comporta igual que sin la propiedad', () => {
    expect(
      etiquetaCompeticion({ nombre: 'Liga Manual', categoria: 'Infantil', genero: 'Femenino', division: null, grupo: null, tipoCompeticion: null })
    ).toBe('Liga Manual')
  })
})
