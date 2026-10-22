import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #964: tras una Server Action, la pantalla se recarga con `refresh()`
// (`next/cache`) dentro de la propia acción, no con `router.refresh()` en el
// componente (una segunda petición que repite el layout y la página). Un
// `router.refresh()` solo se queda donde `refresh()` no puede ir (después de
// un `fetch`, junto a un `router.push`…) y lleva encima una línea
// `// refresh-cliente: <motivo>`. Este test falla si aparece uno sin ella.
// Ver docs/ARCHITECTURE.md §«Recarga de la pantalla tras una acción».

const RAIZ = process.cwd()
const CARPETAS = ['app', 'components', 'layout', 'lib']
const LINEAS_PREVIAS = 3

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

function llamadasSinNota(ruta: string): number[] {
  const lineas = readFileSync(ruta, 'utf8').split(/\r?\n/)
  const sinNota: number[] = []
  lineas.forEach((linea, i) => {
    if (!/\brouter\.refresh\(\)/.test(linea)) return
    if (/^\s*(\/\/|\*|\/\*)/.test(linea)) return // mención en un comentario
    const contexto = lineas.slice(Math.max(0, i - LINEAS_PREVIAS), i + 1)
    if (!contexto.some((l) => l.includes('refresh-cliente:'))) sinNota.push(i + 1)
  })
  return sinNota
}

describe('recarga de la pantalla desde las acciones (techdebt #964)', () => {
  const todos = CARPETAS.flatMap((c) => ficheros(join(RAIZ, c)))

  it('encuentra ficheros que comprobar', () => {
    expect(todos.length).toBeGreaterThan(100)
  })

  it('todo router.refresh() lleva una nota «refresh-cliente:» con su motivo', () => {
    const incumplen = todos.flatMap((ruta) => llamadasSinNota(ruta).map((linea) => `${relative(RAIZ, ruta)}:${linea}`))
    expect(incumplen).toEqual([])
  })

  it('las notas no quedan huérfanas: cada «refresh-cliente:» acompaña a un router.refresh()', () => {
    const huerfanas = todos.flatMap((ruta) => {
      const lineas = readFileSync(ruta, 'utf8').split(/\r?\n/)
      return lineas.flatMap((linea, i) => {
        if (!linea.includes('refresh-cliente:')) return []
        const siguientes = lineas.slice(i, i + LINEAS_PREVIAS + 4).join('\n')
        return /\brouter\.refresh\(\)/.test(siguientes) ? [] : [`${relative(RAIZ, ruta)}:${i + 1}`]
      })
    })
    expect(huerfanas).toEqual([])
  })
})
