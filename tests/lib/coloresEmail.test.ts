import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { coloresEmail, mezclarHex } from '@/lib/email/coloresEmail'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'

// Feature #715: los emails HTML toman sus colores de la paleta de Ajustes ›
// Apariencia (feature #673), no de hex escritos en las plantillas.

describe('mezclarHex', () => {
  it('mezcla un color sobre un fondo en la proporción dada', () => {
    expect(mezclarHex('#000000', '#FFFFFF', 0)).toBe('#FFFFFF')
    expect(mezclarHex('#000000', '#FFFFFF', 1)).toBe('#000000')
    expect(mezclarHex('#F2C230', '#FFFFFF', 0.2)).toBe('#FCF3D6')
  })
})

describe('coloresEmail', () => {
  it('sin paleta personalizada, usa los valores por defecto de lib/paletaClub.ts', () => {
    expect(coloresEmail(PALETA_POR_DEFECTO)).toEqual({
      primario: '#0F5A2A',
      texto: '#111111',
      textoSecundario: '#555555',
      borde: '#D8D5CF',
      fondoEtiqueta: '#F5F5F0',
      fondoAviso: '#FCF3D6',
      textoAviso: '#111111',
    })
  })

  it('con paleta personalizada, cada color sale de su rol', () => {
    const paleta = {
      primario: '#1E3A8A',
      secundario: '#000000',
      acento: '#222222',
      fondo: '#EEEEEE',
      tarjetas: '#FFFFFF',
      textoSecundario: '#444444',
      bordes: '#CCCCCC',
    }
    expect(coloresEmail(paleta)).toEqual({
      primario: '#1E3A8A',
      texto: '#222222',
      textoSecundario: '#444444',
      borde: '#CCCCCC',
      fondoEtiqueta: '#EEEEEE',
      fondoAviso: '#CCCCCC',
      textoAviso: '#222222',
    })
  })
})

const EMAILS = [
  'lib/email/plantilla.ts',
  'lib/auth/invitacion.ts',
  'lib/auth/recuperacion.ts',
  'lib/auth/cambioEmail.ts',
  'lib/notificarIncidencia.ts',
]

describe('plantillas de email', () => {
  it('ningún color fijo en línea: todos salen de coloresEmail()', () => {
    const plantillas = EMAILS
    const infracciones = plantillas.flatMap((archivo) =>
      (readFileSync(join(process.cwd(), archivo), 'utf8').match(/style="[^"]*#[0-9A-Fa-f]{3,8}\b[^"]*"/g) ?? []).map(
        (estilo) => `${archivo}: ${estilo}`,
      ),
    )
    expect(infracciones).toEqual([])
  })

  it('cabecera, contenedor y pie solo se escriben en la plantilla común', () => {
    const repetidos = EMAILS.filter((archivo) => archivo !== 'lib/email/plantilla.ts').flatMap((archivo) => {
      const codigo = readFileSync(join(process.cwd(), archivo), 'utf8')
      return ['<h2', 'max-width: 480px', 'Enviado con'].filter((cadena) => codigo.includes(cadena)).map((c) => `${archivo}: ${c}`)
    })
    expect(repetidos).toEqual([])
  })
})
