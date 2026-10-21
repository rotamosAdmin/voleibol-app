import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

// Techdebt #901: en serverless (Vercel) la función se congela al enviar la
// respuesta, así que un `notificarX(...).catch(() => {})` suelto pierde el
// email sin error. Todo envío debe esperarse (`await`) o ir envuelto en
// `enSegundoPlano()` (`lib/segundoPlano.ts`, que usa `after()`). Este test
// falla si en `app/` o `lib/` una sentencia llama a `notificar*`/`avisar*`/
// `enviar*` sin ninguna de las dos cosas.

const RAIZ = process.cwd()
const ENVIO = /^(notificar|avisar|enviar)[A-Z]/
// Envoltorios síncronos que ya lanzan sus envíos con `enSegundoPlano()`.
const YA_EN_SEGUNDO_PLANO = new Set(['notificarConflictosPartido', 'avisarIncidenciasBalones'])

function ficheros(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return ficheros(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

/** Nombre de la función de envío de una llamada, también a través de `.catch()`/`.then()`/`.finally()`/`void`. */
function envioSinEsperar(expresion: ts.Expression): string | null {
  let actual: ts.Expression = expresion
  while (true) {
    if (ts.isVoidExpression(actual) || ts.isParenthesizedExpression(actual)) {
      actual = actual.expression
    } else if (
      ts.isCallExpression(actual) &&
      ts.isPropertyAccessExpression(actual.expression) &&
      ['catch', 'then', 'finally'].includes(actual.expression.name.text)
    ) {
      actual = actual.expression.expression
    } else break
  }
  if (
    ts.isCallExpression(actual) &&
    ts.isIdentifier(actual.expression) &&
    ENVIO.test(actual.expression.text) &&
    !YA_EN_SEGUNDO_PLANO.has(actual.expression.text)
  ) {
    return actual.expression.text
  }
  return null
}

function promesasSueltas(ruta: string): string[] {
  const fuente = ts.createSourceFile(ruta, readFileSync(ruta, 'utf8'), ts.ScriptTarget.Latest, true)
  const halladas: string[] = []
  function visitar(nodo: ts.Node) {
    // Una sentencia-expresión sin `await` ni `return`: la promesa se descarta.
    if (ts.isExpressionStatement(nodo)) {
      const nombre = envioSinEsperar(nodo.expression)
      if (nombre) {
        const { line } = fuente.getLineAndCharacterOfPosition(nodo.getStart())
        halladas.push(`${relative(RAIZ, ruta).replace(/\\/g, '/')}:${line + 1} ${nombre}()`)
      }
    }
    ts.forEachChild(nodo, visitar)
  }
  visitar(fuente)
  return halladas
}

describe('envíos de email sin promesas sueltas (#901)', () => {
  it('ningún notificar*/avisar*/enviar* queda sin await ni enSegundoPlano en app/ y lib/', () => {
    const sueltas = [join(RAIZ, 'app'), join(RAIZ, 'lib')].flatMap(ficheros).flatMap(promesasSueltas)
    expect(sueltas).toEqual([])
  })
})
