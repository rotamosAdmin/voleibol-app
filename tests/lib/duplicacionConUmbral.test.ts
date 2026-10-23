import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #908: la duplicación de código se mide con jscpd y CI falla por
// encima del 1,5 %. Este test comprueba que el umbral sigue puesto y que el
// job de CI lo ejecuta; ver docs/CI.md §«Duplicación de código».

const RAIZ = process.cwd()

describe('duplicación de código con umbral', () => {
  it('npm run duplicacion mide el código de la app con un umbral de 1,5 %', () => {
    const paquete = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    const script = paquete.scripts.duplicacion
    expect(script).toBeDefined()
    expect(script).toContain('jscpd')
    expect(script).toMatch(/--threshold 1\.5\b/)
    for (const carpeta of ['app', 'components', 'lib', 'layout']) {
      expect(script).toContain(carpeta)
    }
  })

  it('el job de componentes de CI ejecuta la comprobación', () => {
    const tests = readFileSync(join(RAIZ, '.github', 'workflows', 'tests.yml'), 'utf8')
    expect(tests).toContain('npm run duplicacion')
  })
})
