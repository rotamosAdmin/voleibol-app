import { describe, it, expect } from 'vitest'
import { calcularKpisAgendaHoy } from '@/lib/resumen/kpisAgendaHoy'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'

let siguienteId = 0
function entrada(datos: Partial<AgendaHoyEntrada>): AgendaHoyEntrada {
  siguienteId += 1
  return {
    id: `entrada-${siguienteId}`,
    inicioMinutos: 600,
    horaInicio: '10:00',
    horaFin: '11:30',
    equipoNombre: 'Equipo',
    lugar: null,
    pabellonId: null,
    tipo: 'entrenamiento',
    detalle: 'Entrenamiento',
    ...datos,
  }
}

describe('calcularKpisAgendaHoy (bugfix #730)', () => {
  it('sin entradas, todo a 0', () => {
    expect(calcularKpisAgendaHoy([])).toEqual({ entrenamientos: 0, partidos: 0, pabellones: 0 })
  })

  it('cuenta entrenamientos y partidos por separado, sin los cancelados', () => {
    const kpis = calcularKpisAgendaHoy([
      entrada({ tipo: 'entrenamiento' }),
      entrada({ tipo: 'partido' }),
      entrada({ tipo: 'partido' }),
      entrada({ tipo: 'cancelado' }),
    ])
    expect(kpis).toMatchObject({ entrenamientos: 1, partidos: 2 })
  })

  it('un día solo de partidos locales sincronizados cuenta sus pabellones por el lugar del proveedor', () => {
    const kpis = calcularKpisAgendaHoy([
      entrada({ tipo: 'partido', lugarLocal: 'PABELLON KIKE BLANCO' }),
      entrada({ tipo: 'partido', lugarLocal: 'Pabellón Kike  Blanco ' }),
      entrada({ tipo: 'partido', lugarLocal: 'Polideportivo Municipal' }),
    ])
    expect(kpis).toEqual({ entrenamientos: 0, partidos: 3, pabellones: 2 })
  })

  it('cuenta pabellones propios distintos por pabellonId', () => {
    const kpis = calcularKpisAgendaHoy([
      entrada({ pabellonId: 'p1' }),
      entrada({ pabellonId: 'p1' }),
      entrada({ tipo: 'partido', pabellonId: 'p2' }),
    ])
    expect(kpis.pabellones).toBe(2)
  })

  it('un partido de visitante (sin pabellonId ni lugarLocal) y uno cancelado no cuentan como pabellón', () => {
    const kpis = calcularKpisAgendaHoy([
      entrada({ tipo: 'partido', lugar: 'Pabellón rival' }),
      entrada({ tipo: 'cancelado', pabellonId: 'p1' }),
      entrada({ tipo: 'cancelado', lugarLocal: 'Pabellón local' }),
    ])
    expect(kpis.pabellones).toBe(0)
  })
})
