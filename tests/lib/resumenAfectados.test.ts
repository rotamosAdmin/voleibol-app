import { describe, expect, it } from 'vitest'
import { construirResumenAfectados, type FilaAfectado } from '@/lib/pabellones/resumenAfectados'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const base: FilaAfectado = {
  equipo_id: 'e1',
  equipo_nombre: 'Cadete A',
  cancha_id: 'c1',
  cancha_nombre: 'Pista 1',
  origen: 'puntual',
  dia_semana: null,
  hora_inicio: null,
  sesion_id: 's1',
  fecha_hora: null,
}

describe('construirResumenAfectados', () => {
  it('sin filas avisa de que no hay equipos afectados', () => {
    expect(construirResumenAfectados([], zona)).toBe('No hay equipos con entrenamientos futuros en este recurso.')
  })

  // Bugfix #889: en Vercel el proceso corre en UTC; la hora debe ser la de Madrid.
  it('muestra la hora de Madrid del entrenamiento puntual (verano, CEST)', () => {
    const texto = construirResumenAfectados([{ ...base, fecha_hora: '2026-07-15T16:00:00Z' }], zona)
    expect(texto).toContain('15/07/2026, 18:00')
  })

  it('muestra la hora de Madrid del entrenamiento puntual (invierno, CET)', () => {
    const texto = construirResumenAfectados([{ ...base, fecha_hora: '2026-12-15T17:00:00Z' }], zona)
    expect(texto).toContain('15/12/2026, 18:00')
  })

  it('un entrenamiento tras las 22:00 UTC cae en el día siguiente de Madrid', () => {
    const texto = construirResumenAfectados([{ ...base, fecha_hora: '2026-07-15T22:30:00Z' }], zona)
    expect(texto).toContain('16/07/2026, 00:30')
  })

  it('un horario planificado muestra día y hora tal cual', () => {
    const texto = construirResumenAfectados([
      { ...base, origen: 'planificado', dia_semana: 1, hora_inicio: '18:00:00' },
    ], zona)
    expect(texto).toContain('18:00 (Pista 1, horario planificado)')
  })
})
