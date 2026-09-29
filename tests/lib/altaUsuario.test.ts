import { describe, it, expect } from 'vitest'
import { validarMetodoAutenticacion } from '@/lib/auth/altaUsuario'

describe('validarMetodoAutenticacion', () => {
  it('método "email" sin email: error', () => {
    const resultado = validarMetodoAutenticacion('email', undefined, undefined)
    expect(resultado.error).toBe('El email es obligatorio con el método de acceso elegido.')
  })

  it('método "email" con email: ignora un username sobrante', () => {
    const resultado = validarMetodoAutenticacion('email', 'ana@test.local', 'ana')
    expect(resultado).toEqual({ error: null, emailTrim: 'ana@test.local', usernameTrim: null })
  })

  it('método "usuario" sin username: error', () => {
    const resultado = validarMetodoAutenticacion('usuario', undefined, undefined)
    expect(resultado.error).toBe('El nombre de usuario es obligatorio con el método de acceso elegido.')
  })

  it('método "usuario" con username: ignora un email sobrante', () => {
    const resultado = validarMetodoAutenticacion('usuario', 'ana@test.local', 'ana.ruiz')
    expect(resultado).toEqual({ error: null, emailTrim: null, usernameTrim: 'ana.ruiz' })
  })

  it('método "ambos" exige los dos campos', () => {
    expect(validarMetodoAutenticacion('ambos', undefined, 'ana').error).toBe(
      'El email es obligatorio con el método de acceso elegido.'
    )
    expect(validarMetodoAutenticacion('ambos', 'ana@test.local', undefined).error).toBe(
      'El nombre de usuario es obligatorio con el método de acceso elegido.'
    )
  })

  it('método "ambos" con los dos campos: los conserva ambos', () => {
    const resultado = validarMetodoAutenticacion('ambos', ' ana@test.local ', ' ana.ruiz ')
    expect(resultado).toEqual({ error: null, emailTrim: 'ana@test.local', usernameTrim: 'ana.ruiz' })
  })

  it('nombre de usuario con espacios: error', () => {
    const resultado = validarMetodoAutenticacion('usuario', undefined, 'ana ruiz')
    expect(resultado.error).toMatch(/entre 3 y 30 caracteres/)
  })

  it('nombre de usuario demasiado corto: error', () => {
    const resultado = validarMetodoAutenticacion('usuario', undefined, 'an')
    expect(resultado.error).toMatch(/entre 3 y 30 caracteres/)
  })

  it('nombre de usuario válido con puntos, guiones y guion bajo', () => {
    const resultado = validarMetodoAutenticacion('usuario', undefined, 'ana.ruiz-2_ok')
    expect(resultado.error).toBeNull()
  })
})
