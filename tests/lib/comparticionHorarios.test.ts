import { describe, expect, it } from 'vitest'
import { canchaConPareja, parejaCompartible } from '@/lib/comparticionHorarios'

const OTRO = {
  id: 'h-2',
  equipo_id: 'adultos-2',
  dia_semana: 1,
  hora_inicio: '19:00:00',
  duracion_minutos: 90,
  compartido_con_id: null,
}
const FRANJA = { equipoId: 'adultos-1', diaSemana: 1, horaInicio: '19:00', duracionMinutos: 90 }

describe('parejaCompartible (feature #827)', () => {
  it('devuelve el horario de otro equipo en la misma franja exacta', () => {
    expect(parejaCompartible([OTRO], FRANJA)).toBe(OTRO)
  })

  it('no comparte con más de un conflicto en la cancha', () => {
    expect(parejaCompartible([OTRO, { ...OTRO, id: 'h-3' }], FRANJA)).toBeNull()
  })

  it('no comparte con el propio equipo', () => {
    expect(parejaCompartible([{ ...OTRO, equipo_id: 'adultos-1' }], FRANJA)).toBeNull()
  })

  it('exige mismo día, hora de inicio y duración', () => {
    expect(parejaCompartible([{ ...OTRO, dia_semana: 2 }], FRANJA)).toBeNull()
    expect(parejaCompartible([{ ...OTRO, hora_inicio: '19:30:00' }], FRANJA)).toBeNull()
    expect(parejaCompartible([{ ...OTRO, duracion_minutos: 60 }], FRANJA)).toBeNull()
  })

  it('no comparte con un horario que ya comparte con un tercero, salvo que sea con el propio', () => {
    expect(parejaCompartible([{ ...OTRO, compartido_con_id: 'h-9' }], FRANJA)).toBeNull()
    expect(parejaCompartible([{ ...OTRO, compartido_con_id: 'h-1' }], { ...FRANJA, horarioId: 'h-1' })).not.toBeNull()
  })
})

describe('canchaConPareja (feature #827)', () => {
  it('añade el otro equipo a la cancha', () => {
    expect(canchaConPareja('Cancha 1', 'ADULTOS 2')).toBe('Cancha 1 · con ADULTOS 2')
    expect(canchaConPareja('Cancha 1', null)).toBe('Cancha 1')
    expect(canchaConPareja(null, 'ADULTOS 2')).toBe('Con ADULTOS 2')
  })
})
