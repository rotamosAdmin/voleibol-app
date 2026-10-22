import { describe, it, expect } from 'vitest'
import { aMinutos, duracionEnMinutos, minutosAHora, seSolapanHorarios } from '@/lib/minutosHorario'

describe('aMinutos y minutosAHora', () => {
  it('convierten entre «HH:MM» y minutos desde medianoche', () => {
    expect(aMinutos('00:00')).toBe(0)
    expect(aMinutos('18:30')).toBe(1110)
    expect(minutosAHora(1110)).toBe('18:30')
  })

  it('minutosAHora da la vuelta pasadas las 24 h y con valores negativos', () => {
    expect(minutosAHora(1440 + 30)).toBe('00:30')
    expect(minutosAHora(-30)).toBe('23:30')
  })
})

describe('duracionEnMinutos', () => {
  it('es la diferencia entre las dos horas', () => {
    expect(duracionEnMinutos('18:00', '19:30')).toBe(90)
  })

  it('contempla que el entrenamiento cruce la medianoche', () => {
    expect(duracionEnMinutos('23:30', '00:30')).toBe(60)
  })

  it('con la misma hora es 0, no 24 horas', () => {
    expect(duracionEnMinutos('18:00', '18:00')).toBe(0)
  })
})

describe('seSolapanHorarios', () => {
  it('el mismo día solapa si los intervalos se pisan, y no si solo se tocan', () => {
    expect(seSolapanHorarios(1, 1080, 1170, 1, 1140, 1230)).toBe(true)
    expect(seSolapanHorarios(1, 1080, 1170, 1, 1170, 1260)).toBe(false)
  })

  it('un horario que cruza la medianoche solapa con el del día siguiente', () => {
    // Lunes 23:00 → martes 01:00 (fin 1500) frente a martes 00:30–01:30.
    expect(seSolapanHorarios(1, 1380, 1500, 2, 30, 90)).toBe(true)
    // …y en el otro sentido, desde el martes se mira al lunes anterior.
    expect(seSolapanHorarios(2, 30, 90, 1, 1380, 1500)).toBe(true)
  })

  it('con más de un día de diferencia no pueden solaparse', () => {
    expect(seSolapanHorarios(1, 1080, 1170, 3, 1080, 1170)).toBe(false)
  })
})
