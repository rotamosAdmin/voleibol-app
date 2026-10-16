import { describe, it, expect } from 'vitest'
import { validarClubLiga } from '@/lib/ligas/clubesLigaValidacion'

// Feature #851: solo el nombre del club es obligatorio; persona, email y
// notas/web son opcionales (vacío = null).

describe('validarClubLiga', () => {
  it('admite un club con solo el nombre y normaliza los espacios', () => {
    expect(validarClubLiga({ nombre: '  Club   X ' })).toEqual({
      ok: true,
      club: { nombre: 'Club X', contactoPersona: null, contactoEmail: null, contactoNotas: null },
    })
  })

  it('guarda el contacto cuando se rellena', () => {
    expect(validarClubLiga({ nombre: 'Club X', contactoPersona: 'Ana', contactoEmail: 'ana@clubx.es', contactoNotas: 'https://clubx.es' })).toEqual({
      ok: true,
      club: { nombre: 'Club X', contactoPersona: 'Ana', contactoEmail: 'ana@clubx.es', contactoNotas: 'https://clubx.es' },
    })
  })

  it('exige nombre', () => {
    expect(validarClubLiga({ nombre: '   ' })).toEqual({ ok: false, errores: { nombre: 'El nombre del club es obligatorio.' } })
    expect(validarClubLiga(null)).toMatchObject({ ok: false, errores: { nombre: expect.any(String) } })
  })

  it('rechaza un email mal escrito, pero no uno vacío', () => {
    expect(validarClubLiga({ nombre: 'Club X', contactoEmail: 'no-es-email' })).toEqual({
      ok: false,
      errores: { contactoEmail: 'Introduce un email válido.' },
    })
    expect(validarClubLiga({ nombre: 'Club X', contactoEmail: '  ' })).toMatchObject({ ok: true })
  })

  it('limita la longitud de los textos', () => {
    const resultado = validarClubLiga({ nombre: 'a'.repeat(81), contactoPersona: 'b'.repeat(121), contactoNotas: 'c'.repeat(501) })
    expect(resultado).toMatchObject({ ok: false, errores: { nombre: expect.any(String), contactoPersona: expect.any(String), contactoNotas: expect.any(String) } })
  })
})
