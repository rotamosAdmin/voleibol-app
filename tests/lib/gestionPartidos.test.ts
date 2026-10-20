import { describe, it, expect } from 'vitest'
import { textoFechaPartido } from '@/lib/partidos/gestionPartidos'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

describe('textoFechaPartido', () => {
  it('sin programar, la fecha de su jornada y "Fecha y hora por confirmar" (feature #743)', () => {
    expect(textoFechaPartido({ fechaHora: '2031-10-11T22:00:00.000Z', fechaPorConfirmar: true }, zona)).toBe('12/10/2031 · Fecha y hora por confirmar')
    expect(textoFechaPartido({ fechaHora: '2031-10-12T16:30:00.000Z', fechaPorConfirmar: false }, zona)).toBe('12/10/2031, 18:30')
  })
})
