import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Bugfix #1052: el type check de `next build` agotaba la memoria del contenedor
// de Vercel (`Out of Memory`, SIGKILL) y dejaba sin desplegar los dos clubes.
// Los tipos se comprueban solo en CI, en el job «Tipos y compilación»
// (`tsc --noEmit`). Este test exige las dos mitades: que el build no repita la
// comprobación y que CI no deje de hacerla (docs/CI.md §«Tipos y compilación»).

const raiz = process.cwd()
const leer = (ruta: string) => readFileSync(join(raiz, ruta), 'utf8')

describe('los tipos se comprueban solo en CI', () => {
  it('`next build` de la app no comprueba tipos', () => {
    const config = leer('next.config.ts')
    const app = config.slice(0, config.indexOf('const configWebPublica'))
    expect(app).toMatch(/typescript:\s*\{\s*ignoreBuildErrors:\s*true\s*\}/)
  })

  it('el job «Tipos y compilación» ejecuta tsc sobre la app y la web pública', () => {
    const workflow = leer('.github/workflows/tests.yml')
    expect(workflow).toContain('name: Tipos y compilación')
    expect(workflow).toMatch(/run:\s*npx tsc --noEmit\s*$/m)
    expect(workflow).toMatch(/run:\s*npx tsc --noEmit -p tsconfig\.web-publica\.json\s*$/m)
  })
})
