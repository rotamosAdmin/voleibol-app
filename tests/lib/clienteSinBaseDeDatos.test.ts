import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

// Bugfix #849: `LigaAdapter` (#833) importó `conTransaccion` → `pg`, y
// `construirAdaptador` lo arrastró hasta `competicionesDeTemporada.ts`, que
// importa un componente de cliente: «Module not found: Can't resolve 'dns'»
// al abrir Temporadas. Este test recorre los imports de ejecución desde cada
// fichero `'use client'` y falla si alguno llega a `pg` o a `lib/db/pool`.
// Un fichero `'use server'` corta el recorrido (el cliente solo ve una
// referencia a la acción); los `import type` no cuentan.

const RAIZ = process.cwd()
const EXTENSIONES = ['.tsx', '.ts', '.mjs', '.js', '/index.tsx', '/index.ts']
const PROHIBIDOS = new Set(['pg', join(RAIZ, 'lib/db/pool.ts')])

function ficheros(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return entrada.name === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

function resolverImport(desde: string, especificador: string): string | null {
  let base: string
  if (especificador.startsWith('@/')) base = join(RAIZ, especificador.slice(2))
  else if (especificador.startsWith('.')) base = resolve(dirname(desde), especificador)
  else return null
  if (existsSync(base) && statSync(base).isFile()) return /\.(tsx?|m?js)$/.test(base) ? base : null
  for (const extension of EXTENSIONES) if (existsSync(base + extension)) return base + extension
  return null
}

function importsDeEjecucion(fuente: ts.SourceFile): string[] {
  const especificadores: string[] = []

  function soloTipos(clausula: ts.ImportClause | undefined): boolean {
    if (!clausula) return false
    if (clausula.isTypeOnly) return true
    if (clausula.name) return false
    const enlaces = clausula.namedBindings
    return !!enlaces && ts.isNamedImports(enlaces) && enlaces.elements.length > 0 && enlaces.elements.every((e) => e.isTypeOnly)
  }

  function visitar(nodo: ts.Node) {
    if (ts.isImportDeclaration(nodo) && ts.isStringLiteral(nodo.moduleSpecifier)) {
      if (!soloTipos(nodo.importClause)) especificadores.push(nodo.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(nodo) && nodo.moduleSpecifier && ts.isStringLiteral(nodo.moduleSpecifier)) {
      if (!nodo.isTypeOnly) especificadores.push(nodo.moduleSpecifier.text)
    } else if (
      ts.isCallExpression(nodo) &&
      nodo.expression.kind === ts.SyntaxKind.ImportKeyword &&
      nodo.arguments[0] &&
      ts.isStringLiteral(nodo.arguments[0])
    ) {
      especificadores.push(nodo.arguments[0].text)
    }
    ts.forEachChild(nodo, visitar)
  }

  visitar(fuente)
  return especificadores
}

function directiva(fuente: ts.SourceFile): string | null {
  const [primera] = fuente.statements
  return primera && ts.isExpressionStatement(primera) && ts.isStringLiteral(primera.expression) ? primera.expression.text : null
}

describe('componentes de cliente sin base de datos', () => {
  it('ningún fichero "use client" importa (directa o indirectamente) pg ni lib/db/pool', () => {
    const fuentes = new Map<string, ts.SourceFile>()
    const leer = (archivo: string) => {
      let fuente = fuentes.get(archivo)
      if (!fuente) {
        fuente = ts.createSourceFile(archivo, readFileSync(archivo, 'utf8'), ts.ScriptTarget.Latest, true)
        fuentes.set(archivo, fuente)
      }
      return fuente
    }

    const clientes = [...ficheros(join(RAIZ, 'app')), ...ficheros(join(RAIZ, 'components'))].filter((f) => directiva(leer(f)) === 'use client')
    expect(clientes.length).toBeGreaterThan(0)

    const infracciones = new Set<string>()
    for (const cliente of clientes) {
      const padre = new Map<string, string | null>([[cliente, null]])
      const cola = [cliente]
      while (cola.length > 0) {
        const archivo = cola.shift()!
        const fuente = leer(archivo)
        if (archivo !== cliente && directiva(fuente) === 'use server') continue
        for (const especificador of importsDeEjecucion(fuente)) {
          const destino = resolverImport(archivo, especificador) ?? (PROHIBIDOS.has(especificador) ? especificador : null)
          if (!destino || padre.has(destino)) continue
          padre.set(destino, archivo)
          if (PROHIBIDOS.has(destino)) {
            const cadena: string[] = []
            for (let actual: string | null | undefined = destino; actual; actual = padre.get(actual)) {
              cadena.push(actual.startsWith(RAIZ) ? relative(RAIZ, actual) : actual)
            }
            infracciones.add(cadena.join(' <- '))
          } else {
            cola.push(destino)
          }
        }
      }
    }

    expect([...infracciones]).toEqual([])
  })
})
