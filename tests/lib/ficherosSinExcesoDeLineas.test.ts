import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #970: ningún fichero de código de la app pasa de ~400 líneas sin
// motivo. Se divide por responsabilidad (acciones por subdominio, una pestaña
// por fichero, subcomponentes y hooks por flujo, la carga de una página en
// `lib/`). Si tiene motivo para seguir grande, lleva en el propio fichero la
// nota «supera las ~400 líneas a propósito» con el porqué. El tope es algo más
// holgado que el objetivo para no fallar por un par de líneas.

const RAIZ = process.cwd()
const CARPETAS = ['app', 'lib', 'components', 'layout']
const TOPE = 420
const NOTA = 'supera las ~400 líneas a propósito'

function ficheros(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name)
    if (entrada.isDirectory()) return ficheros(ruta)
    return /\.(ts|tsx)$/.test(entrada.name) ? [ruta] : []
  })
}

describe('tamaño de los ficheros', () => {
  const todos = CARPETAS.flatMap((c) => ficheros(join(RAIZ, c)))

  it('ningún fichero pasa del tope sin una nota que lo justifique', () => {
    const excedidos = todos
      .map((ruta) => ({ ruta, fuente: readFileSync(ruta, 'utf-8') }))
      .filter(({ fuente }) => fuente.split('\n').length > TOPE && !fuente.includes(NOTA))
      .map(({ ruta, fuente }) => `${ruta.slice(RAIZ.length + 1)} (${fuente.split('\n').length} líneas)`)

    expect(excedidos, `Divide estos ficheros por responsabilidad o anota por qué siguen grandes («${NOTA}»)`).toEqual([])
  })
})
