import { describe, it, expect } from 'vitest'
import { validarEmailCuenta } from '@/lib/auth/altaUsuario'
import { nombreCompleto, validarNombrePersona } from '@/lib/personas/nombrePersona'

// Feature #144: ya no hay método de acceso — toda cuenta lleva usuario
// nominal (lo calcula la base de datos) y el email es opcional.
describe('validarEmailCuenta', () => {
  it('recorta el email', () => {
    expect(validarEmailCuenta(' ana@test.local ')).toBe('ana@test.local')
  })

  it('vacío, ausente o no texto: null (cuenta sin email)', () => {
    expect(validarEmailCuenta('  ')).toBeNull()
    expect(validarEmailCuenta(undefined)).toBeNull()
    expect(validarEmailCuenta(42)).toBeNull()
  })
})

describe('validarNombrePersona', () => {
  it('nombre y primer apellido obligatorios', () => {
    expect(validarNombrePersona({ nombre: ' ', primerApellido: 'Pérez' }).error).toBe('El nombre es obligatorio')
    expect(validarNombrePersona({ nombre: 'María', primerApellido: '' }).error).toBe('El primer apellido es obligatorio')
  })

  it('segundo apellido opcional; recorta y deja un solo espacio entre palabras', () => {
    expect(validarNombrePersona({ nombre: ' José   Luis ', primerApellido: 'de la  Fuente', segundoApellido: ' ' })).toEqual({
      error: null,
      nombre: { nombrePila: 'José Luis', primerApellido: 'de la Fuente', segundoApellido: null },
    })
  })

  it('nombreCompleto coincide con la columna generada personas.nombre', () => {
    expect(nombreCompleto({ nombrePila: 'María', primerApellido: 'Pérez', segundoApellido: 'Gómez' })).toBe('María Pérez Gómez')
    expect(nombreCompleto({ nombrePila: 'María', primerApellido: 'Pérez', segundoApellido: null })).toBe('María Pérez')
  })
})
