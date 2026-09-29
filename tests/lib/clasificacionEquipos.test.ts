import { describe, it, expect } from 'vitest'
import { etiquetaTipoPartido, claveTipoPartido } from '@/lib/clasificacionEquipos'

// Issue #538: el badge de tipo de un partido debe distinguir la competición
// real cuando el equipo compite en más de una — antes siempre mostraba el
// tipo de liga genérico del equipo, indistinguible entre competiciones.
describe('etiquetaTipoPartido (issue #538)', () => {
  it('sin tipoCompeticion, usa el tipo de liga del equipo', () => {
    expect(etiquetaTipoPartido({ tipoLiga: 'federado', tipoCompeticion: null })).toBe('Federado')
  })

  it('sin la propiedad tipoCompeticion, se comporta igual que con null', () => {
    expect(etiquetaTipoPartido({ tipoLiga: 'ads' })).toBe('ADS')
  })

  it('con tipoCompeticion, lo antepone al tipo de liga genérico', () => {
    expect(etiquetaTipoPartido({ tipoLiga: 'federado', tipoCompeticion: 'Copa CAM' })).toBe('Copa CAM')
  })

  it('sin ningún tipo de liga conocido ni tipoCompeticion, cae al "—" de etiquetaDe', () => {
    expect(etiquetaTipoPartido({ tipoLiga: null, tipoCompeticion: null })).toBe('—')
  })
})

describe('claveTipoPartido (issue #538)', () => {
  it('sin tipoCompeticion, agrupa por tipoLiga', () => {
    expect(claveTipoPartido({ tipoLiga: 'federado', tipoCompeticion: null })).toBe('federado')
  })

  it('con tipoCompeticion, agrupa por él en vez de por tipoLiga', () => {
    expect(claveTipoPartido({ tipoLiga: 'federado', tipoCompeticion: 'Copa CAM' })).toBe('Copa CAM')
  })

  it('dos partidos del mismo tipoLiga pero distinto tipoCompeticion producen claves distintas', () => {
    const clave1 = claveTipoPartido({ tipoLiga: 'federado', tipoCompeticion: 'Federadas' })
    const clave2 = claveTipoPartido({ tipoLiga: 'federado', tipoCompeticion: 'Copa CAM' })
    expect(clave1).not.toBe(clave2)
  })

  it('sin tipoLiga ni tipoCompeticion, devuelve null', () => {
    expect(claveTipoPartido({ tipoLiga: null, tipoCompeticion: null })).toBeNull()
  })
})
