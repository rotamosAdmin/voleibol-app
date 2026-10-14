import { describe, it, expect } from 'vitest'
import { calcularAnalisisRival, valorarRival, type PartidoParaAnalisis } from '@/lib/partidos/analisisRival'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { analisisRivalWebPublica } from '@/lib/webPublica/analisisRivalWebPublica'
import type { DatosWebPublica } from '@/lib/webPublica/formato'

// Feature #799: análisis del rival con la clasificación y los partidos del club en la competición.
function fila(equipoNombre: string, posicion: number, jugados: number, ganados: number, extra: Partial<FilaClasificacion> = {}): FilaClasificacion {
  return {
    equipoNombre,
    equipoId: null,
    posicion,
    puntos: ganados * 3,
    partidosJugados: jugados,
    partidosGanados: ganados,
    partidosPerdidos: jugados - ganados,
    clubIdExterno: null,
    proveedorCode: 'fmvb',
    ...extra,
  }
}

const FILAS: FilaClasificacion[] = [
  fila('CV Leganés', 1, 10, 9, { partidosGanados3: 7, partidosGanados2: 2, partidosPerdidos1: 1, partidosPerdidos0: 0, setsFavor: 29, setsContra: 8 }),
  fila('Collado Villalba', 4, 10, 5, { equipoId: 'eq-propio', setsFavor: 18, setsContra: 18 }),
  fila('Alcobendas', 8, 10, 4),
]

function partido(id: string, fechaHora: string, extra: Partial<PartidoParaAnalisis> = {}): PartidoParaAnalisis {
  return {
    id,
    rival: 'CV Leganés',
    rivalClubIdExterno: null,
    proveedorCode: 'fmvb',
    fechaHora,
    esLocal: true,
    estado: 'confirmado',
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
    resultadoManual: false,
    ...extra,
  }
}

const VUELTA = partido('vuelta', '2027-02-10T18:00:00Z')

describe('calcularAnalisisRival', () => {
  it('cifras del rival y propias, y valoración', () => {
    const analisis = calcularAnalisisRival(VUELTA, FILAS, [VUELTA])
    expect(analisis.totalEquipos).toBe(3)
    expect(analisis.cifrasRival).toMatchObject({ posicion: 1, ganados: 9, jugados: 10, porcentajeVictorias: 90, ganados3: 7, setsFavor: 29 })
    expect(analisis.cifrasPropias).toMatchObject({ posicion: 4, porcentajeVictorias: 50 })
    expect(analisis.valoracion).toBe('mas_fuerte')
    expect(analisis.pocosDatos).toBe(false)
  })

  it('con menos de 5 partidos jugados por alguno de los dos, avisa de que hay pocos datos', () => {
    const conPocos = (rival: number, propio: number) =>
      calcularAnalisisRival(
        VUELTA,
        [fila('CV Leganés', 1, rival, rival), fila('Collado Villalba', 2, propio, 0, { equipoId: 'eq-propio' })],
        [VUELTA]
      ).pocosDatos
    expect(conPocos(4, 10)).toBe(true)
    expect(conPocos(10, 4)).toBe(true)
    expect(conPocos(5, 5)).toBe(false)
  })

  it('enfrentamientos previos: solo los ya disputados antes de este, del más antiguo al más reciente', () => {
    const ida = partido('ida', '2026-11-10T18:00:00Z', { estado: 'finalizado', setsFavor: 1, setsContra: 3, esLocal: false, resultadoManual: true })
    const copa = partido('copa', '2026-10-01T18:00:00Z', { estado: 'finalizado', setsFavor: 3, setsContra: 2 })
    const otroRival = partido('otro', '2026-12-01T18:00:00Z', { rival: 'Alcobendas', estado: 'finalizado', setsFavor: 3, setsContra: 0 })
    const posterior = partido('posterior', '2027-03-01T18:00:00Z', { estado: 'finalizado', setsFavor: 3, setsContra: 0 })
    const analisis = calcularAnalisisRival(VUELTA, FILAS, [ida, copa, otroRival, posterior, VUELTA])
    expect(analisis.enfrentamientos.map((e) => e.partidoId)).toEqual(['copa', 'ida'])
    expect(analisis.enfrentamientos[1]).toMatchObject({ setsFavor: 1, setsContra: 3, esLocal: false, resultadoManual: true })
  })

  it('sin jornadas disputadas: sin cifras ni valoración', () => {
    const sinJornadas = FILAS.map((f) => ({ ...f, partidosJugados: 0, partidosGanados: 0, partidosPerdidos: 0 }))
    const analisis = calcularAnalisisRival(VUELTA, sinJornadas, [VUELTA])
    expect(analisis.hayJornadas).toBe(false)
    expect(analisis.cifrasRival).toBeNull()
    expect(analisis.valoracion).toBeNull()
    expect(analisis.pocosDatos).toBe(false)
  })

  it('rival que no aparece en la clasificación', () => {
    const analisis = calcularAnalisisRival(partido('x', '2027-01-01T10:00:00Z', { rival: 'Desconocido' }), FILAS, [])
    expect(analisis.hayJornadas).toBe(true)
    expect(analisis.cifrasRival).toBeNull()
    expect(analisis.valoracion).toBeNull()
  })
})

describe('valorarRival', () => {
  const cifras = (porcentajeVictorias: number | null) =>
    ({ porcentajeVictorias }) as Parameters<typeof valorarRival>[0]

  it('±15 puntos de % de victorias', () => {
    expect(valorarRival(cifras(65), cifras(50))).toBe('mas_fuerte')
    expect(valorarRival(cifras(64), cifras(50))).toBe('parejo')
    expect(valorarRival(cifras(36), cifras(50))).toBe('parejo')
    expect(valorarRival(cifras(35), cifras(50))).toBe('asequible')
    expect(valorarRival(cifras(null), cifras(50))).toBeNull()
  })
})

describe('analisisRivalWebPublica', () => {
  // Mismo cálculo con lo que trae datos.json, sin Server Actions.
  const datos = {
    clasificaciones: [{ equipoId: 'eq-propio', competicionId: 'c1', competicionEtiqueta: 'Liga', filas: FILAS }],
    partidos: [
      { ...partido('ida', '2026-11-10T18:00:00Z', { estado: 'finalizado', setsFavor: 3, setsContra: 2 }), competicionId: 'c1' },
      { ...VUELTA, competicionId: 'c1' },
      { ...partido('amistoso', '2026-09-01T18:00:00Z'), competicionId: null },
    ],
  } as unknown as DatosWebPublica

  it('calcula el análisis de un partido de una competición', () => {
    const analisis = analisisRivalWebPublica(datos, 'vuelta')
    expect(analisis?.cifrasRival?.posicion).toBe(1)
    expect(analisis?.enfrentamientos.map((e) => e.partidoId)).toEqual(['ida'])
  })

  it('sin valoración: solo los datos comparativos (bugfix #805)', () => {
    // El rival (90 %) es claramente más fuerte que nuestro equipo (50 %): en la app saldría «más fuerte».
    expect(calcularAnalisisRival(VUELTA, FILAS, [VUELTA]).valoracion).toBe('mas_fuerte')
    const analisis = analisisRivalWebPublica(datos, 'vuelta')
    expect(analisis?.valoracion).toBeNull()
    expect(analisis?.pocosDatos).toBe(false)
    expect(analisis?.cifrasRival).toMatchObject({ porcentajeVictorias: 90 })
    expect(analisis?.cifrasPropias).toMatchObject({ porcentajeVictorias: 50 })
  })

  it('null sin competición (o un datos.json anterior a la #799)', () => {
    expect(analisisRivalWebPublica(datos, 'amistoso')).toBeNull()
    expect(analisisRivalWebPublica(datos, 'no-existe')).toBeNull()
  })
})
