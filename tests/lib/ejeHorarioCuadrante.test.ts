import { describe, it, expect } from 'vitest'
import {
  EJE_HORARIO_POR_DEFECTO,
  alturaTotalCuadrante,
  calcularEjeHorario,
  marcasHoraCuadrante,
  posicionVertical,
} from '@/lib/ejeHorarioCuadrante'

const h = (horas: number, minutos = 0) => horas * 60 + minutos

describe('calcularEjeHorario (bugfix #561)', () => {
  it('sin eventos conserva el eje por defecto 16:30–01:00', () => {
    expect(calcularEjeHorario([])).toEqual({ inicio: h(16, 30), fin: h(25) })
  })

  it('con eventos solo de tarde conserva el eje por defecto', () => {
    const eje = calcularEjeHorario([
      { inicioMinutos: h(17, 15), finMinutos: h(18, 45) },
      { inicioMinutos: h(21, 45), finMinutos: h(23) },
    ])
    expect(eje).toEqual(EJE_HORARIO_POR_DEFECTO)
  })

  it('un partido de mañana amplía el inicio a media hora antes de su hora en punto', () => {
    const eje = calcularEjeHorario([
      { inicioMinutos: h(17, 15), finMinutos: h(18, 45) },
      { inicioMinutos: h(9, 15), finMinutos: h(11, 15) },
    ])
    expect(eje).toEqual({ inicio: h(8, 30), fin: h(25) })
  })

  it('un evento que termina después de la 01:00 amplía el fin a la hora en punto siguiente', () => {
    const eje = calcularEjeHorario([{ inicioMinutos: h(23, 30), finMinutos: h(25, 20) }])
    expect(eje).toEqual({ inicio: h(16, 30), fin: h(26) })
  })

  it('ningún evento queda fuera del eje calculado', () => {
    const eventos = [
      { inicioMinutos: h(10), finMinutos: h(12) },
      { inicioMinutos: h(13, 15), finMinutos: h(15, 15) },
      { inicioMinutos: h(19, 45), finMinutos: h(21, 45) },
    ]
    const eje = calcularEjeHorario(eventos)
    for (const e of eventos) {
      expect(posicionVertical(e.inicioMinutos, eje)).toBeGreaterThanOrEqual(0)
      expect(posicionVertical(e.finMinutos, eje)).toBeLessThanOrEqual(alturaTotalCuadrante(eje))
    }
  })
})

describe('marcasHoraCuadrante', () => {
  it('con el eje por defecto marca de 17:00 a 01:00', () => {
    const marcas = marcasHoraCuadrante(EJE_HORARIO_POR_DEFECTO)
    expect(marcas[0]).toBe(h(17))
    expect(marcas[marcas.length - 1]).toBe(h(25))
  })

  it('con el eje ampliado empieza en la primera hora en punto del rango', () => {
    expect(marcasHoraCuadrante({ inicio: h(8, 30), fin: h(25) })[0]).toBe(h(9))
  })
})
