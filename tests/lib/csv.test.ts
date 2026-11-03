import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { celdaCSV, leerCSV } from '@/lib/csv'

// Techdebt #1043: una celda que empieza por `=`, `+`, `-`, `@`, tabulador o
// retorno se ejecuta como fórmula al abrir el CSV en Excel.
describe('celdaCSV', () => {
  it('entrecomilla y dobla las comillas internas', () => {
    expect(celdaCSV('Infantil "A"; mixto')).toBe('"Infantil ""A""; mixto"')
  })

  it.each(['=HYPERLINK("http://x")', '+1', '-2+3', '@SUM(A1)', '\tA', '\rA'])('neutraliza %j con un apóstrofo delante', (valor) => {
    expect(celdaCSV(valor).startsWith(`"'`)).toBe(true)
  })

  it('deja igual lo que no empieza por un carácter de fórmula', () => {
    expect(celdaCSV('Cadete 1=2')).toBe('"Cadete 1=2"')
    expect(celdaCSV('17:00')).toBe('"17:00"')
    expect(celdaCSV('')).toBe('""')
  })

  it('el parser lee de vuelta el valor neutralizado', () => {
    expect(leerCSV(`a;b\r\n${celdaCSV('=1+1')};${celdaCSV('x;"y"')}`)).toEqual([['a', 'b'], ["'=1+1", 'x;"y"']])
  })
})

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

describe('los CSV que genera la app', () => {
  it('toda ruta que responde un CSV compone sus celdas con celdaCSV', () => {
    const RAIZ = process.cwd()
    const sinCelda = ficheros(join(RAIZ, 'app'))
      .filter((ruta) => {
        const fuente = readFileSync(ruta, 'utf8')
        return /text\/csv/.test(fuente) && !/accept=/.test(fuente) && !/celdaCSV\(/.test(fuente)
      })
      .map((ruta) => relative(RAIZ, ruta).replace(/\\/g, '/'))
    expect(sinCelda).toEqual([])
  })
})
