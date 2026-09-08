import { describe, it, expect } from 'vitest'
import { hashContrasena, verificarContrasena } from '@/lib/auth/contrasena'

describe('hashContrasena / verificarContrasena', () => {
  it('un hash correcto se verifica', () => {
    const hash = hashContrasena('Test1234!')
    expect(verificarContrasena('Test1234!', hash)).toBe(true)
  })

  it('una contraseña incorrecta no se verifica', () => {
    const hash = hashContrasena('Test1234!')
    expect(verificarContrasena('OtraCosa!', hash)).toBe(false)
  })

  it('dos hashes de la misma contraseña no coinciden (salt distinto)', () => {
    const hashA = hashContrasena('Test1234!')
    const hashB = hashContrasena('Test1234!')
    expect(hashA).not.toBe(hashB)
  })

  it('un hash con formato inválido se rechaza sin lanzar', () => {
    expect(() => verificarContrasena('Test1234!', 'sin-separador')).not.toThrow()
    expect(verificarContrasena('Test1234!', 'sin-separador')).toBe(false)
    expect(verificarContrasena('Test1234!', '')).toBe(false)
    expect(verificarContrasena('Test1234!', ':')).toBe(false)
    expect(verificarContrasena('Test1234!', 'salt:zzzz-no-es-hex')).toBe(false)
  })
})
