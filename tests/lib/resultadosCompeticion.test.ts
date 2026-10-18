import { describe, expect, it } from 'vitest'
import { calcularAnalisisRival, type PartidoParaAnalisis } from '@/lib/partidos/analisisRival'
import { corregirActaIrregularCompeticion } from '@/lib/competiciones/partidosCompeticion'
import type { PartidoCompeticionDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { historialRival, resultadosRestoJornada, type PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'
import { resultadosJornadaWebPublica } from '@/lib/webPublica/resultadosJornadaWebPublica'
import { analisisRivalWebPublica } from '@/lib/webPublica/analisisRivalWebPublica'
import type { DatosWebPublica } from '@/lib/webPublica/formato'

// Feature #868: resto de la jornada e historial del rival a partir de todos
// los partidos de la competición.

let contador = 0
function partido(extra: Partial<PartidoCompeticion> & Pick<PartidoCompeticion, 'local' | 'visitante'>): PartidoCompeticion {
  contador += 1
  return {
    id: `ext-${contador}`,
    competicionId: 'c1',
    partidoId: null,
    jornada: '1',
    fechaHora: '2026-10-03T10:00:00.000Z',
    fechaPorConfirmar: false,
    estado: 'finalizado',
    setsLocal: 3,
    setsVisitante: 0,
    detalleSets: null,
    ...extra,
  }
}

const equipo = (nombre: string, clubIdExterno: string | null = null) => ({ nombre, clubIdExterno })

describe('resultadosRestoJornada', () => {
  const nuestro = partido({ id: 'ext-nuestro', partidoId: 'p1', jornada: '5', local: equipo('Nosotros', '21'), visitante: equipo('Rival', '30') })
  const otroJugado = partido({
    jornada: '5',
    fechaHora: '2026-10-03T12:00:00.000Z',
    local: equipo('A'),
    visitante: equipo('B'),
    setsLocal: 1,
    setsVisitante: 3,
  })
  const otroPendiente = partido({
    jornada: '5',
    fechaHora: '2026-10-03T09:00:00.000Z',
    estado: 'confirmado',
    setsLocal: null,
    setsVisitante: null,
    local: equipo('C'),
    visitante: equipo('D'),
  })
  const deOtraJornada = partido({ jornada: '6', local: equipo('E'), visitante: equipo('F') })

  it('devuelve los demás partidos de la misma jornada por fecha, sin el nuestro', () => {
    const r = resultadosRestoJornada({ id: 'p1', jornada: '5' }, [nuestro, otroJugado, otroPendiente, deOtraJornada], 'fmvb')
    expect(r?.jornada).toBe('5')
    expect(r?.proveedorCode).toBe('fmvb')
    expect(r?.partidos).toEqual([otroPendiente, otroJugado])
  })

  it('un partido no disputado conserva su estado sin marcador', () => {
    const r = resultadosRestoJornada({ id: 'p1', jornada: '5' }, [otroPendiente], null)
    expect(r?.partidos[0]).toMatchObject({ estado: 'confirmado', setsLocal: null, setsVisitante: null })
  })

  it('sin jornada no hay nada que mostrar', () => {
    expect(resultadosRestoJornada({ id: 'p1', jornada: null }, [otroJugado], null)).toBeNull()
    expect(resultadosRestoJornada({ id: 'p1', jornada: '  ' }, [otroJugado], null)).toBeNull()
  })

  it('con solo nuestro partido en la jornada, la lista queda vacía', () => {
    expect(resultadosRestoJornada({ id: 'p1', jornada: '5' }, [nuestro], null)?.partidos).toEqual([])
  })
})

describe('historialRival', () => {
  const nuestroPartido = { rival: 'CV Leganés', rivalClubIdExterno: '27', fechaHora: '2026-11-14T10:00:00.000Z' }

  it('lista los partidos jugados del rival, local o visitante, desde su perspectiva y del más antiguo al más reciente', () => {
    const ganaComoVisitante = partido({
      jornada: '2',
      fechaHora: '2026-10-17T10:00:00.000Z',
      local: equipo('Equipo Y', '40'),
      visitante: equipo('CV Leganés', '27'),
      setsLocal: 1,
      setsVisitante: 3,
      detalleSets: [
        { local: 10, visitante: 25 },
        { local: 20, visitante: 25 },
        { local: 25, visitante: 23 },
        { local: 23, visitante: 25 },
      ],
    })
    const pierdeComoLocal = partido({
      jornada: '3',
      fechaHora: '2026-10-24T10:00:00.000Z',
      local: equipo('CV Leganés', '27'),
      visitante: equipo('Equipo Z', '41'),
      setsLocal: 2,
      setsVisitante: 3,
    })
    const primero = partido({ jornada: '1', fechaHora: '2026-10-10T10:00:00.000Z', local: equipo('CV LEGANÉS', '27'), visitante: equipo('Equipo X', '42') })

    const r = historialRival(nuestroPartido, [pierdeComoLocal, ganaComoVisitante, primero])

    expect(r.map((x) => x.jornada)).toEqual(['1', '2', '3'])
    expect(r[0]).toMatchObject({ esLocal: true, setsRival: 3, setsContrario: 0, contrario: { nombre: 'Equipo X' } })
    expect(r[1]).toMatchObject({ esLocal: false, setsRival: 3, setsContrario: 1, contrario: { nombre: 'Equipo Y' } })
    expect(r[1].detalleSets).toEqual([
      { favor: 25, contra: 10 },
      { favor: 25, contra: 20 },
      { favor: 23, contra: 25 },
      { favor: 25, contra: 23 },
    ])
    expect(r[2]).toMatchObject({ setsRival: 2, setsContrario: 3 })
  })

  it('no cuenta partidos sin disputar, sin marcador, sin fecha confirmada ni posteriores al inicio del nuestro (historial congelado)', () => {
    const r = historialRival(nuestroPartido, [
      partido({ estado: 'confirmado', setsLocal: null, setsVisitante: null, local: equipo('CV Leganés', '27'), visitante: equipo('A') }),
      partido({ setsLocal: null, setsVisitante: null, local: equipo('CV Leganés', '27'), visitante: equipo('B') }),
      partido({ fechaPorConfirmar: true, local: equipo('CV Leganés', '27'), visitante: equipo('C') }),
      partido({ fechaHora: '2026-11-14T10:00:00.000Z', local: equipo('CV Leganés', '27'), visitante: equipo('D') }),
      partido({ fechaHora: '2026-11-20T10:00:00.000Z', local: equipo('CV Leganés', '27'), visitante: equipo('E') }),
    ])
    expect(r).toEqual([])
  })

  it('reconoce al rival por club si el nombre no coincide, salvo que el club tenga varios equipos en la competición', () => {
    const abreviado = partido({ local: equipo('LEGANES A', '27'), visitante: equipo('Equipo X', '42') })
    expect(historialRival(nuestroPartido, [abreviado])).toHaveLength(1)

    const delMismoClub = partido({ local: equipo('LEGANES B', '27'), visitante: equipo('Equipo Y', '43') })
    expect(historialRival(nuestroPartido, [abreviado, delMismoClub])).toEqual([])
  })

  it('incluye los partidos jugados contra nuestro equipo', () => {
    const contraNosotros = partido({ local: equipo('Nosotros', '21'), visitante: equipo('CV Leganés', '27'), partidoId: 'p0' })
    expect(historialRival(nuestroPartido, [contraNosotros])).toHaveLength(1)
  })
})

describe('corregirActaIrregularCompeticion', () => {
  const base: PartidoCompeticionDTO = {
    externalId: '1',
    jornada: '1',
    fechaHoraISO: '2026-10-03T10:00:00.000Z',
    fechaPorConfirmar: false,
    localNombre: 'A',
    localClubIdExterno: null,
    visitanteNombre: 'B',
    visitanteClubIdExterno: null,
    estado: 'finalizado',
    setsLocal: 0,
    setsVisitante: 0,
    detalleSets: [{ local: 0, visitante: 0 }],
  }

  it('un finalizado sin ganador se guarda como confirmado y sin marcador', () => {
    const r = corregirActaIrregularCompeticion(base, 5)
    expect(r.estado).toBe('confirmado')
    expect(r).not.toHaveProperty('setsLocal')
    expect(r).not.toHaveProperty('detalleSets')
  })

  it('un marcador válido, un no finalizado o una competición sin número fijo de sets no se tocan', () => {
    const valido = { ...base, setsLocal: 3, setsVisitante: 1 }
    expect(corregirActaIrregularCompeticion(valido, 5)).toBe(valido)
    const pendiente = { ...base, estado: 'confirmado' as const }
    expect(corregirActaIrregularCompeticion(pendiente, 5)).toBe(pendiente)
    expect(corregirActaIrregularCompeticion(base, null)).toBe(base)
  })
})

describe('web pública', () => {
  const nuestroPartido = {
    id: 'p1',
    rival: 'Rival',
    rivalClubIdExterno: '30',
    proveedorCode: 'fmvb',
    fechaHora: '2026-10-10T10:00:00.000Z',
    esLocal: true,
    estado: 'finalizado',
    setsFavor: 3,
    setsContra: 0,
    detalleSets: null,
    resultadoManual: false,
    competicionId: 'c1',
    jornada: '5',
  }
  function datos(partidosCompeticion?: PartidoCompeticion[]): DatosWebPublica {
    return {
      version: 1,
      generadoEn: '2026-10-10T10:00:00.000Z',
      club: { nombre: 'Club', nombreCorto: 'Club', escudoUrl: null, paleta: null },
      temporadaNombre: null,
      equipos: [],
      partidos: [nuestroPartido],
      clasificaciones: [],
      partidosCompeticion,
    } as unknown as DatosWebPublica
  }

  it('resultados de la jornada sobre datos.json, solo de su competición', () => {
    const ajeno = partido({ jornada: '5', competicionId: 'otra', local: equipo('X'), visitante: equipo('Y') })
    const delGrupo = partido({ jornada: '5', local: equipo('A'), visitante: equipo('B') })
    const r = resultadosJornadaWebPublica(datos([ajeno, delGrupo]), 'p1')
    expect(r?.partidos).toEqual([delGrupo])
    expect(r?.proveedorCode).toBe('fmvb')
  })

  it('un datos.json anterior a la #868 (sin partidosCompeticion) no ofrece resultados', () => {
    expect(resultadosJornadaWebPublica(datos(undefined), 'p1')).toBeNull()
    expect(analisisRivalWebPublica(datos(undefined), 'p1')?.resultadosRival).toEqual([])
  })

  it('el análisis del rival lleva su historial', () => {
    const delRival = partido({ fechaHora: '2026-10-03T10:00:00.000Z', local: equipo('Rival', '30'), visitante: equipo('Otro') })
    expect(analisisRivalWebPublica(datos([delRival]), 'p1')?.resultadosRival).toHaveLength(1)
  })
})

describe('calcularAnalisisRival', () => {
  it('sin los partidos de la competición, el historial del rival queda vacío', () => {
    const p: PartidoParaAnalisis = {
      id: 'p1',
      rival: 'Rival',
      rivalClubIdExterno: null,
      proveedorCode: null,
      fechaHora: '2026-10-10T10:00:00.000Z',
      esLocal: true,
      estado: 'confirmado',
      setsFavor: null,
      setsContra: null,
      detalleSets: null,
      resultadoManual: false,
    }
    expect(calcularAnalisisRival(p, [], []).resultadosRival).toEqual([])
  })
})
