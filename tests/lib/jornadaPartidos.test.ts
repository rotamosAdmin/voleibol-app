import { describe, it, expect } from 'vitest'
import { jornadaActual, jornadasDePartidos, jornadasVecinas } from '@/lib/partidos/jornadaPartidos'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const HOY = '2026-10-14'

const partido = (jornada: string | null, fechaHora: string, estado = 'pendiente') => ({ jornada, fechaHora, estado })

describe('jornadas del periodo Jornada (feature #807)', () => {
  it('jornadas distintas, en orden numérico y sin los partidos sin jornada', () => {
    expect(jornadasDePartidos([partido('10', '2026-12-01T10:00:00Z'), partido('2', '2026-10-01T10:00:00Z'), partido(null, 'x'), partido('2', 'y')])).toEqual([
      '2',
      '10',
    ])
  })

  describe('jornadaActual', () => {
    it('la del próximo partido pendiente desde hoy, aunque otra competición vaya por una jornada más baja', () => {
      const partidos = [
        partido('3', '2026-10-04T10:00:00Z', 'finalizado'),
        partido('5', '2026-10-25T10:00:00Z'),
        partido('4', '2026-10-18T10:00:00Z'),
        partido('2', '2026-10-19T10:00:00Z'),
      ]
      expect(jornadaActual(partidos, HOY, zona)).toBe('4')
    })

    it('cuenta un partido de hoy de madrugada (Europe/Madrid), y no los finalizados ni cancelados', () => {
      const partidos = [
        partido('6', '2026-10-13T22:30:00Z'), // 14 oct 00:30 en Madrid
        partido('5', '2026-10-14T09:00:00Z', 'finalizado'),
        partido('4', '2026-10-14T08:00:00Z', 'cancelado'),
      ]
      expect(jornadaActual(partidos, HOY, zona)).toBe('6')
    })

    it('si ya no queda ninguno pendiente, la última; sin jornadas, null', () => {
      expect(jornadaActual([partido('9', '2026-05-01T10:00:00Z', 'finalizado'), partido('10', '2026-05-08T10:00:00Z', 'finalizado')], HOY, zona)).toBe('10')
      expect(jornadaActual([partido(null, '2026-11-01T10:00:00Z')], HOY, zona)).toBeNull()
    })
  })

  describe('jornadasVecinas', () => {
    const lista = ['1', '2', '3', '10']

    it('anterior y siguiente; null en los extremos', () => {
      expect(jornadasVecinas(lista, '3')).toEqual({ anterior: '2', siguiente: '10' })
      expect(jornadasVecinas(lista, '1')).toEqual({ anterior: null, siguiente: '2' })
      expect(jornadasVecinas(lista, '10')).toEqual({ anterior: '3', siguiente: null })
    })

    it('una jornada que no está en la lista salta a las más cercanas', () => {
      expect(jornadasVecinas(lista, '5')).toEqual({ anterior: '3', siguiente: '10' })
      expect(jornadasVecinas(lista, null)).toEqual({ anterior: null, siguiente: null })
    })
  })
})
