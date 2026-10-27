import { describe, it, expect } from 'vitest'
import {
  FORMATO_CONFIGURACION,
  VERSION_ESQUEMA_CONFIGURACION,
  construirConfiguracionPortable,
  type ConfiguracionPortable,
} from '@/lib/configuracionPortable'
import {
  ERROR_FORMATO_CONFIGURACION,
  TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB,
  interpretarConfiguracionPortable,
  resumirCambiosConfiguracion,
  type ConfiguracionImportada,
} from '@/lib/importarConfiguracion'
import type { DatosIdentidadClub } from '@/lib/identidadClub'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'
import { ZONA_HORARIA_POR_DEFECTO, fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

// Hoy en la zona del club de prueba.
const HOY_CLUB = fechaHoyEnZonaClub(ZONA_HORARIA_POR_DEFECTO).fechaISO

// Issue #725: interpretación del fichero de "Exportar configuración" (mismas
// validaciones que cada pestaña, todo o nada) y resumen de cambios.

const IDENTIDAD: DatosIdentidadClub = {
  nombre: 'Club Voleibol Collado Villalba',
  nombreCorto: 'Collado Villalba',
  nombreApp: null,
  subtitulo: null,
  ciudad: 'Collado Villalba, Madrid',
  emailContacto: 'club@cvillalba.es',
  telefono: null,
  web: null,
  descripcion: null,
  cif: 'G12345678',
  numeroRegistro: null,
  fechaConstitucion: '2005-03-15',
  redInstagram: 'cvillalba',
  redX: null,
  redFacebook: null,
  redYoutube: null,
}

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function fichero(cambios: Partial<ConfiguracionPortable> = {}): Record<string, unknown> {
  return {
    ...construirConfiguracionPortable(
      { identidad: IDENTIDAD, paleta: null, duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' },
      { escudo: null, login: null },
      { exportadoEn: '2026-10-10T16:00:00.000Z', versionAplicacion: '1.0.0' }
    ),
    ...cambios,
  }
}

function interpretarOk(entrada: unknown) {
  const resultado = interpretarConfiguracionPortable(entrada, HOY_CLUB)
  if (!resultado.ok) throw new Error(resultado.errores.join(' | '))
  return resultado
}

describe('interpretarConfiguracionPortable', () => {
  it('acepta el fichero que genera la exportación', () => {
    const { configuracion, avisos } = interpretarOk(fichero())
    expect(configuracion.identidad).toEqual(IDENTIDAD)
    expect(configuracion.paleta).toBeNull()
    expect(configuracion.duracionEntrenamientoMinutos).toBe(75)
    expect(configuracion.zonaHoraria).toBe('Atlantic/Canary')
    expect(configuracion.imagenes).toEqual({ escudo: { accion: 'conservar' }, login: { accion: 'conservar' } })
    expect(avisos).toEqual([])
  })

  it.each([
    ['no es un objeto', 'texto'],
    ['es null', null],
    ['es un array', []],
    ['tiene otro formato', { ...fichero(), formato: 'otra-app/config' }],
    ['no tiene versión del esquema', { ...fichero(), versionEsquema: undefined }],
    ['tiene una versión no entera', { ...fichero(), versionEsquema: 1.5 }],
  ])('rechaza un fichero que %s', (_, entrada) => {
    expect(interpretarConfiguracionPortable(entrada, HOY_CLUB)).toEqual({ ok: false, errores: [ERROR_FORMATO_CONFIGURACION] })
  })

  it('rechaza una versión del esquema más nueva que la soportada', () => {
    const resultado = interpretarConfiguracionPortable({ ...fichero(), versionEsquema: VERSION_ESQUEMA_CONFIGURACION + 1 }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores[0]).toMatch(/versión más nueva de la aplicación/)
  })

  it('ignora las claves desconocidas, también dentro de cada sección', () => {
    const entrada = {
      ...fichero(),
      usuarios: [{ email: 'x@x.es' }],
      identidad: { ...IDENTIDAD, escudo_url: 'https://malo.example/x.png', id: 'abc' },
      general: { duracionEntrenamientoMinutos: 75, idioma: 'en' },
    }
    const { configuracion } = interpretarOk(entrada)
    expect(configuracion.identidad).toEqual(IDENTIDAD)
    expect(Object.keys(configuracion)).toEqual(['identidad', 'paleta', 'duracionEntrenamientoMinutos', 'zonaHoraria', 'imagenes'])
  })

  it('un fichero sin zona horaria (anterior a la #720) conserva la del club', () => {
    const { configuracion } = interpretarOk({ ...fichero(), general: { duracionEntrenamientoMinutos: 75 } })
    expect(configuracion.zonaHoraria).toBeNull()
  })

  it('rechaza una zona horaria que no existe', () => {
    const resultado = interpretarConfiguracionPortable({ ...fichero(), general: { duracionEntrenamientoMinutos: 75, zonaHoraria: 'Marte/Olimpo' } }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores).toContain('General › Zona horaria: no es una zona horaria válida.')
  })

  it('normaliza la identidad igual que el guardado manual', () => {
    const { configuracion } = interpretarOk({
      ...fichero(),
      identidad: { ...IDENTIDAD, emailContacto: 'CLUB@CVILLALBA.ES', web: 'www.cvillalba.es', redX: 'https://x.com/cvillalba' },
    })
    expect(configuracion.identidad.emailContacto).toBe('club@cvillalba.es')
    expect(configuracion.identidad.web).toBe('https://www.cvillalba.es')
    expect(configuracion.identidad.redX).toBe('cvillalba')
  })

  it('avisa, sin rechazarlo, si el nombre oficial no termina en el nombre corto', () => {
    const resultado = interpretarOk({ ...fichero(), identidad: { ...IDENTIDAD, nombre: 'Dragons Voleibol Moralzarzal' } })
    expect(resultado.configuracion.identidad.nombre).toBe('Dragons Voleibol Moralzarzal')
    expect(resultado.avisos).toEqual([expect.stringMatching(/^Nombre corto: La cabecera mostrará solo «Collado Villalba»/)])
  })

  it('recoge todos los errores de todas las secciones (todo o nada)', () => {
    const resultado = interpretarConfiguracionPortable({
      ...fichero(),
      identidad: { ...IDENTIDAD, nombre: '', emailContacto: 'no-es-email' },
      apariencia: { paleta: { ...PALETA_POR_DEFECTO, primario: 'verde' } },
      general: { duracionEntrenamientoMinutos: 500 },
    }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores).toEqual([
      'Identidad › Nombre oficial: Este campo es obligatorio.',
      'Identidad › Email de contacto: Email no válido.',
      'Apariencia › Color primario: Introduce un color hexadecimal, por ejemplo #0F5A2A.',
      expect.stringMatching(/^General › Duración por defecto de entrenamiento: La duración debe estar entre 15 y 180/),
    ])
  })

  it('rechaza una paleta con contraste de texto insuficiente', () => {
    const resultado = interpretarConfiguracionPortable({
      ...fichero(),
      apariencia: { paleta: { ...PALETA_POR_DEFECTO, primario: '#FFFF00' } },
    }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores.some((error) => error.startsWith('Apariencia › Color primario:'))).toBe(true)
  })

  it('guarda como null una paleta igual a la de por defecto', () => {
    expect(interpretarOk({ ...fichero(), apariencia: { paleta: PALETA_POR_DEFECTO } }).configuracion.paleta).toBeNull()
    const propia = { ...PALETA_POR_DEFECTO, primario: '#0B4A22' }
    expect(interpretarOk({ ...fichero(), apariencia: { paleta: propia } }).configuracion.paleta).toEqual(propia)
  })

  it.each(['identidad', 'apariencia', 'general', 'imagenes'])('rechaza un fichero sin la sección %s', (seccion) => {
    const entrada = fichero()
    delete entrada[seccion]
    expect(interpretarConfiguracionPortable(entrada, HOY_CLUB).ok).toBe(false)
  })

  it('decodifica una imagen incrustada para sustituir la actual', () => {
    const { configuracion } = interpretarOk({
      ...fichero(),
      imagenes: { escudo: { incluida: true, tipo: 'image/png', datos: `data:image/png;base64,${PNG_1X1}` }, login: null },
    })
    const escudo = configuracion.imagenes.escudo
    expect(escudo.accion).toBe('sustituir')
    if (escudo.accion !== 'sustituir') return
    expect(escudo.contenido.equals(Buffer.from(PNG_1X1, 'base64'))).toBe(true)
    expect(configuracion.imagenes.login).toEqual({ accion: 'conservar' })
  })

  it('conserva la imagen con incluida: false y avisa de cargarla por separado', () => {
    const resultado = interpretarOk({
      ...fichero(),
      imagenes: { escudo: null, login: { incluida: false, motivo: 'No se ha podido incluir.' } },
    })
    expect(resultado.configuracion.imagenes.login).toEqual({ accion: 'conservar' })
    expect(resultado.avisos).toEqual([
      'Imagen login: no viene en el archivo. Se conserva la actual; cárgala por separado en Ajustes › Identidad.',
    ])
  })

  it.each([
    ['un data URI de otro tipo', { incluida: true, tipo: 'image/svg+xml', datos: 'data:image/svg+xml;base64,PHN2Zz4=' }],
    ['una URL en vez de los datos', { incluida: true, tipo: 'image/png', datos: 'https://malo.example/escudo.png' }],
    ['base64 corrupto', { incluida: true, tipo: 'image/png', datos: 'data:image/png;base64,¡no!' }],
    ['un objeto sin incluida', { datos: `data:image/png;base64,${PNG_1X1}` }],
  ])('rechaza una imagen con %s', (_, escudo) => {
    const resultado = interpretarConfiguracionPortable({ ...fichero(), imagenes: { escudo, login: null } }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores[0]).toMatch(/^Escudo del club: /)
  })

  it('rechaza una imagen que supera el máximo', () => {
    const grande = Buffer.alloc(TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB * 1024 + 1).toString('base64')
    const resultado = interpretarConfiguracionPortable({
      ...fichero(),
      imagenes: { escudo: { incluida: true, tipo: 'image/png', datos: `data:image/png;base64,${grande}` }, login: null },
    }, HOY_CLUB)
    expect(resultado.ok).toBe(false)
  })
})

describe('resumirCambiosConfiguracion', () => {
  const IMPORTADA: ConfiguracionImportada = {
    identidad: IDENTIDAD,
    paleta: null,
    duracionEntrenamientoMinutos: 90,
    zonaHoraria: 'Europe/Madrid',
    imagenes: { escudo: { accion: 'conservar' }, login: { accion: 'conservar' } },
  }

  it('sin diferencias, no hay cambios', () => {
    expect(resumirCambiosConfiguracion({ identidad: IDENTIDAD, paleta: null, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Europe/Madrid' }, IMPORTADA)).toEqual([])
  })

  it('sin zona en el fichero, la zona no es un cambio', () => {
    expect(
      resumirCambiosConfiguracion({ identidad: IDENTIDAD, paleta: null, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Atlantic/Canary' }, { ...IMPORTADA, zonaHoraria: null })
    ).toEqual([])
  })

  it('lista campo a campo lo que cambia en cada sección', () => {
    const cambios = resumirCambiosConfiguracion(
      {
        identidad: { ...IDENTIDAD, nombreCorto: 'Villalba', telefono: '600000000' },
        paleta: { ...PALETA_POR_DEFECTO, primario: '#0B4A22' },
        duracionEntrenamientoMinutos: 75,
        zonaHoraria: 'Atlantic/Canary',
      },
      { ...IMPORTADA, imagenes: { escudo: { accion: 'sustituir', contenido: Buffer.from('x') }, login: { accion: 'conservar' } } }
    )
    expect(cambios).toEqual([
      { seccion: 'Identidad', campo: 'Nombre corto', antes: 'Villalba', despues: 'Collado Villalba' },
      { seccion: 'Identidad', campo: 'Teléfono', antes: '600000000', despues: null },
      { seccion: 'Apariencia', campo: 'Color primario', antes: '#0B4A22', despues: '#0F5A2A' },
      { seccion: 'General', campo: 'Duración por defecto de entrenamiento', antes: '75 min', despues: '90 min' },
      { seccion: 'General', campo: 'Zona horaria', antes: 'Atlantic/Canary', despues: 'Europe/Madrid' },
      { seccion: 'Imágenes', campo: 'Escudo del club', antes: 'Imagen actual', despues: 'Imagen del archivo' },
    ])
  })

  it('compara la paleta efectiva: null y la de por defecto no son un cambio', () => {
    expect(
      resumirCambiosConfiguracion({ identidad: IDENTIDAD, paleta: PALETA_POR_DEFECTO, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Europe/Madrid' }, IMPORTADA)
    ).toEqual([])
  })

  it('el formato del fichero exportado es el que se importa', () => {
    expect(fichero().formato).toBe(FORMATO_CONFIGURACION)
  })
})
