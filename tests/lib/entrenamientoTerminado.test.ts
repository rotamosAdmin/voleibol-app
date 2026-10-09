import { describe, it, expect } from 'vitest'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'

// Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados) no
// ofrece cancelar ni deshacer la cancelación.
describe('entrenamientoTerminado', () => {
  const ahora = new Date('2026-10-09T18:00:00+02:00')

  it('no ha terminado si todavía no ha empezado', () => {
    expect(entrenamientoTerminado('2026-10-09T19:00:00+02:00', 90, ahora)).toBe(false)
  })

  it('no ha terminado mientras está en curso', () => {
    expect(entrenamientoTerminado('2026-10-09T17:00:00+02:00', 90, ahora)).toBe(false)
  })

  it('ha terminado justo a la hora de fin', () => {
    expect(entrenamientoTerminado('2026-10-09T16:30:00+02:00', 90, ahora)).toBe(true)
  })

  it('ha terminado si es de un día anterior', () => {
    expect(entrenamientoTerminado('2026-10-08T18:00:00+02:00', 90, ahora)).toBe(true)
  })

  it('sin duración, cuenta 90 minutos (como el SQL)', () => {
    expect(entrenamientoTerminado('2026-10-09T16:31:00+02:00', null, ahora)).toBe(false)
    expect(entrenamientoTerminado('2026-10-09T16:30:00+02:00', null, ahora)).toBe(true)
  })

  it('acepta también un Date (las filas de pg traen timestamptz como Date)', () => {
    expect(entrenamientoTerminado(new Date('2026-10-09T10:00:00+02:00'), 90, ahora)).toBe(true)
  })
})
