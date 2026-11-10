import { describe, it, expect } from 'vitest'
import { calcularInformacionEquipo, claveDelEquipo, ultimosResultados } from '@/lib/equipos/informacionEquipo'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

// Feature #1066: información de un equipo (resumen, racha, evolución por jornada…) a partir de los partidos de toda la competición.

function partido(extra: Partial<PartidoCompeticion> & Pick<PartidoCompeticion, 'id' | 'local' | 'visitante'>): PartidoCompeticion {
  return {
    competicionId: 'c1',
    partidoId: null,
    jornada: '1',
    fechaHora: '2026-10-10T18:00:00.000Z',
    fechaPorConfirmar: false,
    estado: 'finalizado',
    setsLocal: 3,
    setsVisitante: 0,
    detalleSets: null,
    ...extra,
  }
}

const A = { nombre: 'Cadete Negro', clubIdExterno: '10' }
const B = { nombre: 'CV Leganés', clubIdExterno: '20' }
const C = { nombre: 'CV Getafe', clubIdExterno: '30' }

const PARTIDOS: PartidoCompeticion[] = [
  // J1: A gana 3-0 a B en casa; C descansa.
  partido({ id: 'p1', jornada: '1', fechaHora: '2026-10-10T18:00:00.000Z', local: A, visitante: B, setsLocal: 3, setsVisitante: 0, detalleSets: [{ local: 25, visitante: 20 }, { local: 25, visitante: 18 }, { local: 25, visitante: 22 }] }),
  // J2: C gana 3-0 a A (fuera para A).
  partido({ id: 'p2', jornada: '2', fechaHora: '2026-10-17T18:00:00.000Z', local: C, visitante: A, setsLocal: 3, setsVisitante: 0 }),
  // J3: pendiente.
  partido({ id: 'p3', jornada: '3', fechaHora: '2026-10-24T18:00:00.000Z', local: A, visitante: B, estado: 'confirmado', setsLocal: null, setsVisitante: null }),
  // J4: sin fecha, por confirmar.
  partido({ id: 'p4', jornada: '4', fechaHora: '2026-10-31T00:00:00.000Z', fechaPorConfirmar: true, local: C, visitante: A, estado: 'pendiente_programacion', setsLocal: null, setsVisitante: null }),
  // Cancelado: no es un próximo partido.
  partido({ id: 'p5', jornada: '5', fechaHora: '2026-11-07T18:00:00.000Z', local: B, visitante: A, estado: 'cancelado', setsLocal: null, setsVisitante: null }),
]

const FILA_PROPIA = { equipoNombre: 'Cadete Negro', equipoId: 'eq1', clubIdExterno: '10', puntos: 3 } as FilaClasificacion

describe('claveDelEquipo', () => {
  it('reconoce el equipo por nombre, sin tildes ni mayúsculas', () => {
    expect(claveDelEquipo({ nombre: 'CADETE NEGRO', clubIdExterno: null }, PARTIDOS)).toBe('cadete negro')
  })

  it('si el nombre no coincide usa el club, solo si tiene un único equipo', () => {
    expect(claveDelEquipo({ nombre: 'C.V. Leganés A', clubIdExterno: '20' }, PARTIDOS)).toBe('cv leganes')
    const dosEquipos = [...PARTIDOS, partido({ id: 'x', local: { nombre: 'CV Leganés B', clubIdExterno: '20' }, visitante: C })]
    expect(claveDelEquipo({ nombre: 'C.V. Leganés A', clubIdExterno: '20' }, dosEquipos)).toBeNull()
  })
})

describe('calcularInformacionEquipo', () => {
  const info = calcularInformacionEquipo(FILA_PROPIA, PARTIDOS)!

  it('sin fila propia o sin poder identificarla en los partidos no hay información', () => {
    expect(calcularInformacionEquipo(null, PARTIDOS)).toBeNull()
    expect(calcularInformacionEquipo({ ...FILA_PROPIA, equipoNombre: 'Otro', clubIdExterno: '99' }, PARTIDOS)).toBeNull()
  })

  it('los resultados van del más reciente al más antiguo, vistos desde nuestro equipo', () => {
    expect(info.resultados.map((r) => r.id)).toEqual(['p2', 'p1'])
    expect(info.resultados[0]).toMatchObject({ esLocal: false, rival: 'CV Getafe', setsFavor: 0, setsContra: 3 })
    expect(info.resultados[1]).toMatchObject({ esLocal: true, rival: 'CV Leganés', setsFavor: 3, setsContra: 0 })
    expect(info.resultados[1].detalleSets).toEqual([{ favor: 25, contra: 20 }, { favor: 25, contra: 18 }, { favor: 25, contra: 22 }])
  })

  it('la racha es la última primero (victoria = true)', () => {
    expect(info.racha).toEqual([false, true])
  })

  it('el balance local y visitante cuenta cada sede por separado', () => {
    expect(info.local).toEqual({ jugados: 1, ganados: 1, perdidos: 0, setsFavor: 3, setsContra: 0 })
    expect(info.visitante).toEqual({ jugados: 1, ganados: 0, perdidos: 1, setsFavor: 0, setsContra: 3 })
  })

  it('los próximos son los no jugados ni cancelados, con la fecha por confirmar marcada', () => {
    expect(info.proximos.map((p) => p.id)).toEqual(['p3', 'p4'])
    expect(info.proximos[1]).toMatchObject({ fechaPorConfirmar: true, esLocal: false, rival: 'CV Getafe' })
  })

  it('la evolución rehace puntos y posición tras cada jornada', () => {
    expect(info.evolucion).toEqual([
      { jornada: '1', puntos: 3, posicion: 1, totalEquipos: 3 },
      // C gana a A: igualan a 3 puntos y C desempata por victorias − derrotas.
      { jornada: '2', puntos: 3, posicion: 2, totalEquipos: 3 },
    ])
  })

  it('avisa de si los puntos finales coinciden con la clasificación oficial', () => {
    expect(info.coincideConOficial).toBe(true)
    expect(calcularInformacionEquipo({ ...FILA_PROPIA, puntos: 5 }, PARTIDOS)!.coincideConOficial).toBe(false)
    expect(calcularInformacionEquipo({ ...FILA_PROPIA, puntos: null }, PARTIDOS)!.coincideConOficial).toBeNull()
  })

  it('un partido que llega al último set reparte 2 y 1 puntos', () => {
    const reñido = [partido({ id: 'r', local: A, visitante: B, setsLocal: 2, setsVisitante: 3 })]
    const resultado = calcularInformacionEquipo({ ...FILA_PROPIA, puntos: 1 }, reñido)!
    expect(resultado.evolucion).toEqual([{ jornada: '1', puntos: 1, posicion: 2, totalEquipos: 2 }])
    expect(resultado.coincideConOficial).toBe(true)
  })

  it('sin partidos jugados no hay evolución ni resultados', () => {
    const resultado = calcularInformacionEquipo(FILA_PROPIA, [PARTIDOS[2]])!
    expect(resultado.evolucion).toEqual([])
    expect(resultado.resultados).toEqual([])
    expect(resultado.racha).toEqual([])
    expect(resultado.coincideConOficial).toBeNull()
  })

  it('las jornadas se ordenan numéricamente aunque lleguen como texto', () => {
    const jornadas = ['2', '10', '1'].map((j, i) =>
      partido({ id: `j${j}`, jornada: j, fechaHora: `2026-10-${10 + i}T18:00:00.000Z`, local: A, visitante: B })
    )
    const resultado = calcularInformacionEquipo({ ...FILA_PROPIA, puntos: 9 }, jornadas)!
    expect(resultado.evolucion.map((p) => p.jornada)).toEqual(['1', '2', '10'])
  })
})

describe('ultimosResultados', () => {
  it('devuelve los n más recientes, del más reciente al más antiguo, sin alterar la lista', () => {
    const lista = [{ fechaHora: '2026-10-01T10:00:00Z' }, { fechaHora: '2026-10-03T10:00:00Z' }, { fechaHora: '2026-10-02T10:00:00Z' }]
    expect(ultimosResultados(lista, 2).map((r) => r.fechaHora)).toEqual(['2026-10-03T10:00:00Z', '2026-10-02T10:00:00Z'])
    expect(lista[0].fechaHora).toBe('2026-10-01T10:00:00Z')
  })
})
