import { describe, it, expect } from 'vitest'
import { enmascararDni } from '@/lib/dni'

describe('enmascararDni', () => {
  it('deja a la vista los 4 últimos caracteres', () => {
    expect(enmascararDni('12345678A')).toBe('•••••678A')
    expect(enmascararDni('X1234567L')).toBe('•••••567L')
  })

  it('ignora espacios alrededor', () => {
    expect(enmascararDni('  12345678A ')).toBe('•••••678A')
  })

  it('sin DNI devuelve null', () => {
    expect(enmascararDni(null)).toBeNull()
    expect(enmascararDni('')).toBeNull()
    expect(enmascararDni('   ')).toBeNull()
  })

  it('un valor de 4 caracteres o menos se oculta entero', () => {
    expect(enmascararDni('123A')).toBe('••••')
  })
})
