import { describe, it, expect } from 'vitest'
import { enlaceContactoPatrocinador, validarPatrocinador } from '@/lib/patrocinadores'

// Feature #812 (Ajustes › Patrocinadores): validación compartida por el
// formulario y las Server Actions.

const VALIDOS = {
  nombre: '  GlobalSport  ',
  descripcion: 'Material deportivo y equipamiento',
  web: 'www.globalsport.es',
  direccion: 'C/ Deporte, 12 - Collado Villalba',
  personaContacto: '',
  email: 'Info@GlobalSport.es',
  telefono: '918 123 456',
  destinoLogo: 'web',
  accionContacto: 'email',
}

describe('validarPatrocinador', () => {
  it('normaliza: recorta, web con https://, email en minúsculas, opcionales vacíos a null', () => {
    const resultado = validarPatrocinador(VALIDOS)

    expect(resultado).toEqual({
      ok: true,
      datos: {
        nombre: 'GlobalSport',
        descripcion: 'Material deportivo y equipamiento',
        web: 'https://www.globalsport.es',
        direccion: 'C/ Deporte, 12 - Collado Villalba',
        personaContacto: null,
        email: 'info@globalsport.es',
        telefono: '918 123 456',
        destinoLogo: 'web',
        accionContacto: 'email',
      },
    })
  })

  it('nombre y web son obligatorios', () => {
    const resultado = validarPatrocinador({ ...VALIDOS, nombre: ' ', web: '' })

    expect(resultado).toEqual({
      ok: false,
      errores: { nombre: 'Este campo es obligatorio.', web: 'Este campo es obligatorio.' },
    })
  })

  it('valida el formato de web, email y teléfono', () => {
    const resultado = validarPatrocinador({ ...VALIDOS, web: 'no es una web', email: 'sin-arroba', telefono: 'llámame', accionContacto: 'web' })

    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(Object.keys(resultado.errores).sort()).toEqual(['email', 'telefono', 'web'])
  })

  it('la acción de contacto debe apuntar a un dato rellenado', () => {
    expect(validarPatrocinador({ ...VALIDOS, email: '', accionContacto: 'email' })).toEqual({
      ok: false,
      errores: { accionContacto: 'Para escribir un email, rellena el email.' },
    })
    expect(validarPatrocinador({ ...VALIDOS, telefono: '', accionContacto: 'telefono' })).toEqual({
      ok: false,
      errores: { accionContacto: 'Para llamar, rellena el teléfono.' },
    })
  })

  it('rechaza un destino o una acción desconocidos', () => {
    const resultado = validarPatrocinador({ ...VALIDOS, destinoLogo: 'javascript:', accionContacto: 'otra' })

    expect(resultado).toMatchObject({ ok: false, errores: { destinoLogo: 'Elige una opción.', accionContacto: 'Elige una opción.' } })
  })

  it('ignora cualquier clave que no sea un campo (logoUrl, orden, id)', () => {
    const resultado = validarPatrocinador({ ...VALIDOS, logoUrl: 'https://otro.es/x.png', orden: 1, id: 'x' })

    expect(resultado.ok && Object.keys(resultado.datos)).not.toContain('logoUrl')
  })

  it('aplica la longitud máxima', () => {
    expect(validarPatrocinador({ ...VALIDOS, nombre: 'a'.repeat(81) })).toEqual({
      ok: false,
      errores: { nombre: 'Máximo 80 caracteres.' },
    })
  })
})

describe('enlaceContactoPatrocinador', () => {
  const base = { web: 'https://www.mahou.es', email: 'hola@mahou.es', telefono: '+34 910 123 456' }

  it.each([
    ['web', 'https://www.mahou.es'],
    ['email', 'mailto:hola@mahou.es'],
    ['telefono', 'tel:+34910123456'],
    ['ninguna', null],
  ] as const)('%s → %s', (accionContacto, esperado) => {
    expect(enlaceContactoPatrocinador({ ...base, accionContacto })).toBe(esperado)
  })
})
