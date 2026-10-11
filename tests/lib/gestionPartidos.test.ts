import { describe, it, expect } from 'vitest'
import { textoFechaPartido } from '@/lib/partidos/gestionPartidos'

describe('textoFechaPartido', () => {
  it('sin programar, la fecha de su jornada y "Fecha y hora por confirmar" (feature #743)', () => {
    expect(textoFechaPartido({ fechaHora: '2031-10-11T22:00:00.000Z', fechaPorConfirmar: true })).toBe('12/10/2031 · Fecha y hora por confirmar')
    expect(textoFechaPartido({ fechaHora: '2031-10-12T16:30:00.000Z', fechaPorConfirmar: false })).toBe('12/10/2031, 18:30')
  })
})
