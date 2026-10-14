import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

// Bugfix #802: la web pública se compila con `output: "export"`
// (`npm run build:web-publica`), que no admite Server Actions — basta con que
// una esté en el árbol de imports, aunque nunca se llame. `MenuUsuario` (#723)
// importó `cerrarSesion` y la publicación se rompió sin que ninguna PR lo
// viera: ese build solo corre en `publicar-web-publica.yml`. Este test recorre
// los imports de ejecución desde las páginas `*.publica.tsx` y falla si alguno
// llega a un fichero `'use server'`. Los `import type` no cuentan: se borran
// al compilar.

const RAIZ = process.cwd()
const EXTENSIONES = ['.tsx', '.ts', '.mjs', '.js', '/index.tsx', '/index.ts']

function paginasPublicas(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return paginasPublicas(ruta)
    return entrada.name.endsWith('.publica.tsx') ? [ruta] : []
  })
}

function resolverImport(desde: string, especificador: string): string | null {
  let base: string
  if (especificador.startsWith('@/')) base = join(RAIZ, especificador.slice(2))
  else if (especificador.startsWith('.')) base = resolve(dirname(desde), especificador)
  else return null // paquetes de node_modules
  if (existsSync(base) && statSync(base).isFile()) return /\.(tsx?|m?js)$/.test(base) ? base : null
  for (const extension of EXTENSIONES) if (existsSync(base + extension)) return base + extension
  return null
}

/** Especificadores importados en tiempo de ejecución (sin `import type` ni imports con todo `type`). */
function importsDeEjecucion(fuente: ts.SourceFile): string[] {
  const especificadores: string[] = []

  function soloTipos(clausula: ts.ImportClause | undefined): boolean {
    if (!clausula) return false // `import './x'`: efecto lateral, cuenta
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

function esUseServer(fuente: ts.SourceFile): boolean {
  const [primera] = fuente.statements
  return !!primera && ts.isExpressionStatement(primera) && ts.isStringLiteral(primera.expression) && primera.expression.text === 'use server'
}

describe('web pública sin Server Actions', () => {
  it('ninguna página *.publica.tsx importa (directa o indirectamente) un fichero "use server"', () => {
    const paginas = paginasPublicas(join(RAIZ, 'app'))
    expect(paginas.length).toBeGreaterThan(0)

    const padre = new Map<string, string | null>(paginas.map((p) => [p, null]))
    const cola = [...paginas]
    const infracciones: string[] = []

    while (cola.length > 0) {
      const archivo = cola.shift()!
      const fuente = ts.createSourceFile(archivo, readFileSync(archivo, 'utf8'), ts.ScriptTarget.Latest, true)

      if (esUseServer(fuente)) {
        const cadena: string[] = []
        for (let actual: string | null | undefined = archivo; actual; actual = padre.get(actual)) cadena.push(relative(RAIZ, actual))
        infracciones.push(cadena.join(' <- '))
        continue
      }

      for (const especificador of importsDeEjecucion(fuente)) {
        const destino = resolverImport(archivo, especificador)
        if (destino && !padre.has(destino)) {
          padre.set(destino, archivo)
          cola.push(destino)
        }
      }
    }

    expect(infracciones).toEqual([])
  })
})
