import { describe, it, expect } from 'vitest'
import { errorDorsal } from '@/lib/dorsalCamiseta'

// Techdebt #897: rango del dorsal (también el CHECK de equipo_deportistas).

describe('errorDorsal', () => {
  it.each([null, 0, 7, 99])('acepta %j', (dorsal) => {
    expect(errorDorsal(dorsal)).toBeNull()
  })

  it.each([-1, 100, 7.5, NaN])('rechaza %j', (dorsal) => {
    expect(errorDorsal(dorsal)).toMatch(/entre 0 y 99/)
  })
})
