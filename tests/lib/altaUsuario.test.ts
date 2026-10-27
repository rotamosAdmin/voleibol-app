import { describe, it, expect } from 'vitest'
import { nombreCompleto, validarNombrePersona } from '@/lib/personas/nombrePersona'

// El email opcional de una cuenta se valida en tests/lib/validacionEmail.test.ts.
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
