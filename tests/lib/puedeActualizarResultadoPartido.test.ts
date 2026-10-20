import { describe, it, expect } from 'vitest'
import { puedeActualizarResultadoPartido } from '@/lib/partidos/puedeActualizarResultadoPartido'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// 7 oct 2026, 18:00 en Madrid.
const AHORA = new Date(construirFechaHora(zona, '2026-10-07', '18:00'))

describe('puedeActualizarResultadoPartido (issue #620, extraída en la feature #632)', () => {
  it('sí: ya empezado, no finalizado y sincronizable', () => {
    expect(puedeActualizarResultadoPartido({ estado: 'confirmado', fechaHora: construirFechaHora(zona, '2026-10-07', '17:00') }, true, AHORA)).toBe(true)
  })

  it('no: aún no ha empezado', () => {
    expect(puedeActualizarResultadoPartido({ estado: 'confirmado', fechaHora: construirFechaHora(zona, '2026-10-07', '19:00') }, true, AHORA)).toBe(false)
  })

  it('sí: de un día anterior que sigue sin resultado (feature #632)', () => {
    expect(puedeActualizarResultadoPartido({ estado: 'confirmado', fechaHora: construirFechaHora(zona, '2026-10-04', '20:00') }, true, AHORA)).toBe(true)
  })

  it('no: finalizado, cancelado o no sincronizable', () => {
    const fechaHora = construirFechaHora(zona, '2026-10-07', '17:00')
    expect(puedeActualizarResultadoPartido({ estado: 'finalizado', fechaHora }, true, AHORA)).toBe(false)
    expect(puedeActualizarResultadoPartido({ estado: 'cancelado', fechaHora }, true, AHORA)).toBe(false)
    expect(puedeActualizarResultadoPartido({ estado: 'confirmado', fechaHora }, false, AHORA)).toBe(false)
  })

  it('sí: finalizado con resultado manual, para traer el oficial (feature #799)', () => {
    const fechaHora = construirFechaHora(zona, '2026-10-07', '17:00')
    expect(puedeActualizarResultadoPartido({ estado: 'finalizado', fechaHora, resultadoManual: true }, true, AHORA)).toBe(true)
    expect(puedeActualizarResultadoPartido({ estado: 'finalizado', fechaHora, resultadoManual: true }, false, AHORA)).toBe(false)
  })
})
