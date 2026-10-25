import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Bugfix #1023: los stubs globales de los tests de componentes
// (`vi.stubGlobal`) los quita tests/components/setup/setupTests.ts en su
// `afterEach`, después de `cleanup()`. Un fichero de test que los quite en su
// propio `afterEach` lo hace ANTES de desmontar (Vitest ejecuta los
// `afterEach` en orden inverso al de registro): un efecto de montaje que
// React aún tenía pendiente se ejecuta al desmontar sin `fetch`,
// `matchMedia`… simulados. Fallaba de forma intermitente con la máquina
// cargada (`ResizeObserver is not defined` en WebPublicaClub.test.tsx).

const RAIZ = join(process.cwd(), 'tests/components')

/** Ficheros que llaman a `vi.unstubAllGlobals()` a propósito, con su motivo. */
const PERMITIDOS: Record<string, string> = {
  'tests/components/setup/setupTests.ts': 'el único sitio que quita los stubs, después de cleanup()',
  'tests/components/GlobalesTrasElTest.test.tsx': 'reproduce el fallo del bugfix #1023',
}

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

describe('tests de componentes sin unstubAllGlobals propio (bugfix #1023)', () => {
  it('ningún fichero de test quita los stubs globales por su cuenta', () => {
    const infractores = ficheros(RAIZ)
      .map((ruta) => ({ ruta: relative(process.cwd(), ruta).replace(/\\/g, '/'), texto: readFileSync(ruta, 'utf-8') }))
      .filter((f) => f.texto.includes('unstubAllGlobals') && !(f.ruta in PERMITIDOS))
      .map((f) => f.ruta)
    expect(infractores).toEqual([])
  })

  it('el setup quita los stubs después de desmontar', () => {
    const setup = readFileSync(join(RAIZ, 'setup/setupTests.ts'), 'utf-8')
    expect(setup.indexOf('cleanup()')).toBeGreaterThan(-1)
    expect(setup.indexOf('cleanup()')).toBeLessThan(setup.indexOf('vi.unstubAllGlobals()'))
  })
})
