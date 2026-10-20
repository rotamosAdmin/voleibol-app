import { describe, it, expect } from 'vitest'
import { errorVigenciaHorario, formatearFechaVigencia, textoVigenciaHorario } from '@/lib/vigenciaHorario'

describe('errorVigenciaHorario (feature #75)', () => {
  it('acepta una vigencia dentro de la temporada, incluso de un solo día', () => {
    expect(errorVigenciaHorario('2026-09-01', '2027-06-30', '2027-06-30')).toBeNull()
    expect(errorVigenciaHorario('2026-09-01', '2026-09-01', '2027-06-30')).toBeNull()
  })

  it('exige fecha de inicio y de fin', () => {
    expect(errorVigenciaHorario('', '2027-06-30')).toMatch(/inicio/)
    expect(errorVigenciaHorario('2026-09-01', '')).toMatch(/fin del horario/)
  })

  it('rechaza un fin anterior al inicio', () => {
    expect(errorVigenciaHorario('2026-09-02', '2026-09-01')).toMatch(/anterior/)
  })

  it('rechaza un fin posterior al final de la temporada', () => {
    expect(errorVigenciaHorario('2026-09-01', '2027-07-01', '2027-06-30')).toMatch(/final de la temporada/)
  })

  it('sin final de temporada conocido, no limita por arriba', () => {
    expect(errorVigenciaHorario('2026-09-01', '2030-01-01')).toBeNull()
  })
})

describe('textoVigenciaHorario', () => {
  it('formatea el rango', () => {
    expect(formatearFechaVigencia('2026-10-05')).toBe('05/10/2026')
    expect(textoVigenciaHorario('2026-09-01', '2027-06-30')).toBe('Del 01/09/2026 al 30/06/2027')
  })

  it('un horario antiguo sin fecha de fin lo indica', () => {
    expect(textoVigenciaHorario('2026-09-01', null)).toBe('Desde 01/09/2026 · Sin fecha de fin')
  })
})
