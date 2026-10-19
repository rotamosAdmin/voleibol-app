import { describe, it, expect } from 'vitest'
import { esEquipoDescanso, textoContraRival } from '@/lib/partidos/descanso'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'

// Feature #870
describe('esEquipoDescanso', () => {
  it('reconoce «DESCANSA» sin distinguir mayúsculas ni espacios', () => {
    expect(esEquipoDescanso('DESCANSA')).toBe(true)
    expect(esEquipoDescanso('  Descansa ')).toBe(true)
    expect(esEquipoDescanso('DESCANSA 4')).toBe(true)
    expect(esEquipoDescanso('Descansa - Jornada 4')).toBe(true)
  })
  it('no confunde otros equipos', () => {
    expect(esEquipoDescanso('CV Descansa Mucho')).toBe(false)
    expect(esEquipoDescanso('Descansadores')).toBe(false)
    expect(esEquipoDescanso('')).toBe(false)
    expect(esEquipoDescanso(null)).toBe(false)
  })
})

describe('textos de un partido contra DESCANSA', () => {
  it('textoContraRival', () => {
    expect(textoContraRival('Infantil', 'CV Leganés')).toBe('Infantil vs CV Leganés')
    expect(textoContraRival('Infantil', 'DESCANSA...')).toBe('Infantil · Descansa esta jornada')
  })
  it('textoEnfrentamiento (listas compactas)', () => {
    expect(textoEnfrentamiento({ equipoNombre: 'Infantil', rival: 'DESCANSA...', posicionPropia: 3 })).toBe('Infantil (3º) · Descansa esta jornada')
    expect(textoEnfrentamiento({ equipoNombre: 'Infantil', rival: 'CV Pinto', posicionPropia: 3, posicionRival: 5 })).toBe('Infantil (3º) vs CV Pinto (5º)')
  })
})
