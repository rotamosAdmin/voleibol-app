import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #969: FMVB y RFEVB compartían bloques copiados (peticiones HTTP,
// normalización de resultados, escudos). Lo común vive en `ClienteFontventa`
// y cada adaptador lo usa por composición: son clases independientes, que
// pueden dejar de parecerse sin arrastrar a la otra. Este test falla si un
// adaptador vuelve a hacer `fetch` propio, hereda de otra clase o redefine
// helpers que ya da el cliente.

const DIR = join(process.cwd(), 'lib/competiciones/proveedores')
const ADAPTADORES = ['FMVBAdapter.ts', 'RFEVBAdapter.ts']
const HELPERS_DEL_CLIENTE = ['numeroONulo', 'quitarAcentos', 'normalizarCategoria', 'normalizarGenero', 'setsDetalle', 'estadoPartido', 'obtenerJSON(']

describe('adaptadores de federación', () => {
  for (const archivo of ADAPTADORES) {
    const fuente = readFileSync(join(DIR, archivo), 'utf-8')

    it(`${archivo} no hace fetch propio`, () => {
      expect(fuente).not.toMatch(/\bfetch\(/)
    })

    it(`${archivo} no hereda de otra clase`, () => {
      expect(fuente).not.toMatch(/class \w+ extends /)
    })

    it(`${archivo} no redefine los helpers del cliente`, () => {
      for (const helper of HELPERS_DEL_CLIENTE) {
        expect(fuente, helper).not.toMatch(new RegExp(`function ${helper.replace('(', '\\(')}`))
      }
    })

    it(`${archivo} usa ClienteFontventa`, () => {
      expect(fuente).toContain("from './ClienteFontventa'")
    })
  }
})

// Feature #1062: el adaptador de Clupik sigue el mismo patrón con su propio
// cliente: las peticiones (y su control de bloqueos) solo en `ClienteClupik`.
describe('adaptador de Clupik', () => {
  const fuente = readFileSync(join(DIR, 'ClupikAdapter.ts'), 'utf-8')

  it('no hace fetch propio ni hereda de otra clase', () => {
    expect(fuente).not.toMatch(/\bfetch\(/)
    expect(fuente).not.toMatch(/class \w+ extends /)
  })

  it('usa ClienteClupik', () => {
    expect(fuente).toContain("from './ClienteClupik'")
  })

  it('lee las páginas con un analizador de HTML', () => {
    expect(readFileSync(join(DIR, 'paginasClupik.ts'), 'utf-8')).toContain("from 'parse5'")
  })
})
