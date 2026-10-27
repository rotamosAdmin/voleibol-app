import { describe, it, expect } from 'vitest'
import { usuarioDeRed, validarIdentidadClub, webVisible } from '@/lib/identidadClub'
import { ZONA_HORARIA_POR_DEFECTO, fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

// Hoy en la zona del club de prueba.
const HOY_CLUB = fechaHoyEnZonaClub(ZONA_HORARIA_POR_DEFECTO).fechaISO

// Feature #672: validación y normalización de Ajustes › Identidad,
// compartida por el formulario y la Server Action.

const MINIMO = { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'Collado Villalba' }

describe('validarIdentidadClub', () => {
  it('acepta solo los obligatorios y deja el resto a null', () => {
    const resultado = validarIdentidadClub(MINIMO, HOY_CLUB)

    expect(resultado).toEqual({
      ok: true,
      datos: {
        ...MINIMO,
        nombreApp: null,
        subtitulo: null,
        ciudad: null,
        emailContacto: null,
        telefono: null,
        web: null,
        descripcion: null,
        cif: null,
        numeroRegistro: null,
        fechaConstitucion: null,
        redInstagram: null,
        redX: null,
        redFacebook: null,
        redYoutube: null,
      },
    })
  })

  it('exige nombre oficial y nombre corto', () => {
    const resultado = validarIdentidadClub({ nombre: '   ', nombreCorto: '' }, HOY_CLUB)

    expect(resultado).toEqual({
      ok: false,
      errores: { nombre: 'Este campo es obligatorio.', nombreCorto: 'Este campo es obligatorio.' },
    })
  })

  it('normaliza sin alterar datos legítimos', () => {
    const resultado = validarIdentidadClub({
      ...MINIMO,
      nombre: '  Club   Voleibol Collado Villalba ',
      emailContacto: ' Club@CVillalba.es ',
      telefono: '+34 600 000 000',
      web: 'www.cvillalba.es',
      cif: 'g80696065',
      descripcion: '  Primera línea  \r\n\r\n\r\n\r\nSegunda   línea ',
      redInstagram: '@cvillalba',
      redX: 'https://twitter.com/cvillalba?lang=es',
      redFacebook: 'facebook.com/cvillalba/',
      redYoutube: 'https://www.youtube.com/@cvillalba',
    }, HOY_CLUB)

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.datos).toMatchObject({
      nombre: 'Club Voleibol Collado Villalba',
      emailContacto: 'club@cvillalba.es',
      telefono: '+34 600 000 000',
      web: 'https://www.cvillalba.es',
      cif: 'G80696065',
      descripcion: 'Primera línea\n\nSegunda línea',
      redInstagram: 'cvillalba',
      redX: 'cvillalba',
      redFacebook: 'cvillalba',
      redYoutube: 'cvillalba',
    })
  })

  it('rechaza formatos no válidos junto a su campo', () => {
    const resultado = validarIdentidadClub({
      ...MINIMO,
      emailContacto: 'club@',
      telefono: '600-ABC',
      web: 'no es una web',
      fechaConstitucion: '2005-02-30',
      redInstagram: 'https://www.facebook.com/cvillalba',
    }, HOY_CLUB)

    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(Object.keys(resultado.errores).sort()).toEqual(
      ['emailContacto', 'fechaConstitucion', 'redInstagram', 'telefono', 'web'].sort()
    )
  })

  it('rechaza una fecha de constitución futura', () => {
    const resultado = validarIdentidadClub({ ...MINIMO, fechaConstitucion: '2999-01-01' }, HOY_CLUB)

    expect(resultado).toEqual({ ok: false, errores: { fechaConstitucion: 'La fecha no puede ser futura.' } })
  })

  it('limita la longitud de cada campo', () => {
    const resultado = validarIdentidadClub({ ...MINIMO, nombreCorto: 'x'.repeat(41) }, HOY_CLUB)

    expect(resultado).toEqual({ ok: false, errores: { nombreCorto: 'Máximo 40 caracteres.' } })
  })

  // Feature #1020: el nombre con el que se instala la app es opcional.
  it('el nombre de la aplicación es opcional, se recorta y admite hasta 30 caracteres', () => {
    const con = validarIdentidadClub({ ...MINIMO, nombreApp: '  Voleibol   CVillalba ' }, HOY_CLUB)
    expect(con.ok && con.datos.nombreApp).toBe('Voleibol CVillalba')

    const vacio = validarIdentidadClub({ ...MINIMO, nombreApp: '   ' }, HOY_CLUB)
    expect(vacio.ok && vacio.datos.nombreApp).toBeNull()

    const largo = validarIdentidadClub({ ...MINIMO, nombreApp: 'x'.repeat(31) }, HOY_CLUB)
    expect(largo).toEqual({ ok: false, errores: { nombreApp: 'Máximo 30 caracteres.' } })
  })

  it('ignora cualquier campo que no sea de Identidad (payload manipulado)', () => {
    const resultado = validarIdentidadClub({ ...MINIMO, id: 'otro', escudoUrl: 'https://malicioso', razonSocial: 'X' }, HOY_CLUB)

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.datos).not.toHaveProperty('id')
    expect(resultado.datos).not.toHaveProperty('escudoUrl')
    expect(resultado.datos).not.toHaveProperty('razonSocial')
  })

  it('no falla con una entrada que no es un objeto', () => {
    expect(validarIdentidadClub(null, HOY_CLUB).ok).toBe(false)
    expect(validarIdentidadClub('texto', HOY_CLUB).ok).toBe(false)
  })
})

describe('usuarioDeRed', () => {
  it('extrae el usuario de un enlace de su red y rechaza el de otra', () => {
    expect(usuarioDeRed('redInstagram', 'instagram.com/cvillalba')).toBe('cvillalba')
    expect(usuarioDeRed('redInstagram', 'https://x.com/cvillalba')).toBeNull()
    expect(usuarioDeRed('redYoutube', '/cvillalba')).toBe('cvillalba')
    expect(usuarioDeRed('redX', 'cv villalba')).toBeNull()
  })
})

describe('webVisible', () => {
  it('quita protocolo y barra final', () => {
    expect(webVisible('https://www.cvillalba.es/')).toBe('www.cvillalba.es')
  })
})
