import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #894: la expresión regular de UUID vive en `lib/validacion.ts`
// (`esUuid`). Escribirla de nuevo en un fichero la deja divergir de las demás.

const RAIZ = process.cwd()
const PERMITIDO = 'lib/validacion.ts'
const COPIA_UUID = /\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}/i

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

describe('validación de UUID sin copias', () => {
  it('solo lib/validacion.ts define la expresión regular de UUID', () => {
    const copias = ['app', 'lib', 'components', 'layout']
      .flatMap((carpeta) => ficheros(join(RAIZ, carpeta)))
      .filter((ruta) => COPIA_UUID.test(readFileSync(ruta, 'utf8')))
      .map((ruta) => relative(RAIZ, ruta).replace(/\\/g, '/'))
      .filter((ruta) => ruta !== PERMITIDO)
    expect(copias).toEqual([])
  })
})
