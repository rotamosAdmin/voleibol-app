import { describe, it, expect } from 'vitest'
import { saludoPorHora } from '@/lib/saludoPorHora'

// Cortes de la cabecera de Resumen (issue #378): 06:00–13:59 días,
// 14:00–19:59 tardes, 20:00–05:59 noches.

describe('saludoPorHora', () => {
  it('devuelve "Buenos días" dentro de la franja de mañana', () => {
    expect(saludoPorHora('06:00')).toEqual({ texto: 'Buenos días', franja: 'dia' })
    expect(saludoPorHora('09:30')).toEqual({ texto: 'Buenos días', franja: 'dia' })
    expect(saludoPorHora('13:59')).toEqual({ texto: 'Buenos días', franja: 'dia' })
  })

  it('devuelve "Buenas tardes" dentro de la franja de tarde', () => {
    expect(saludoPorHora('14:00')).toEqual({ texto: 'Buenas tardes', franja: 'tarde' })
    expect(saludoPorHora('17:45')).toEqual({ texto: 'Buenas tardes', franja: 'tarde' })
    expect(saludoPorHora('19:59')).toEqual({ texto: 'Buenas tardes', franja: 'tarde' })
  })

  it('devuelve "Buenas noches" fuera de las franjas de día y tarde (incluida la madrugada)', () => {
    expect(saludoPorHora('20:00')).toEqual({ texto: 'Buenas noches', franja: 'noche' })
    expect(saludoPorHora('23:30')).toEqual({ texto: 'Buenas noches', franja: 'noche' })
    expect(saludoPorHora('00:15')).toEqual({ texto: 'Buenas noches', franja: 'noche' })
    expect(saludoPorHora('05:59')).toEqual({ texto: 'Buenas noches', franja: 'noche' })
  })
})
