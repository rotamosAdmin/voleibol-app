import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #914: toda tabla y todo bucket de Storage tienen su regla de
// conservación escrita en compliance/09-politica-conservacion.md (borrar,
// resumir y borrar, anonimizar o conservar a propósito; o «no crece con el
// uso», en su lista). Una tabla o un bucket nuevos sin mencionar hacen fallar
// este test: hay que decidir su regla y, si es de borrado, aplicarla en
// `purgar_datos_vencidos()` o en `lib/compliance/purgarDatosVencidos.ts`.
//
// Lee docs/schema.sql (CI comprueba que coincide con las migraciones).

/** Tablas que no son datos del club. */
const EXCEPCIONES: Record<string, string> = {
  pgmigrations: 'control de versiones de node-pg-migrate',
}

const raiz = process.cwd()
const politica = readFileSync(join(raiz, 'compliance/09-politica-conservacion.md'), 'utf8')
const esquema = readFileSync(join(raiz, 'docs/schema.sql'), 'utf8')

/** El nombre aparece como código: `tabla` o `tabla.columna`. */
const mencionada = (nombre: string) => politica.includes(`\`${nombre}\``) || politica.includes(`\`${nombre}.`)

function buckets(): string[] {
  const nombres = new Set<string>()
  const recorrer = (carpeta: string) => {
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const ruta = join(carpeta, entrada.name)
      if (entrada.isDirectory()) recorrer(ruta)
      else if (/\.tsx?$/.test(entrada.name)) {
        for (const [, nombre] of readFileSync(ruta, 'utf8').matchAll(/\bBUCKET_\w+ = '([\w-]+)'/g)) nombres.add(nombre)
      }
    }
  }
  recorrer(join(raiz, 'lib'))
  return [...nombres]
}

describe('regla de conservación para cada tabla y bucket (compliance/09)', () => {
  const tablas = [...esquema.matchAll(/^CREATE TABLE IF NOT EXISTS "public"\."(\w+)"/gm)].map((m) => m[1])

  it('lee las tablas de docs/schema.sql y los buckets de lib/', () => {
    expect(tablas.length).toBeGreaterThan(50)
    expect(buckets()).toEqual(expect.arrayContaining(['incidencias', 'club', 'escudos']))
  })

  it('toda tabla aparece en compliance/09', () => {
    expect(tablas.filter((t) => !(t in EXCEPCIONES) && !mencionada(t))).toEqual([])
  })

  it('todo bucket aparece en compliance/09', () => {
    expect(buckets().filter((b) => !mencionada(b))).toEqual([])
  })

  it('las excepciones siguen existiendo', () => {
    for (const tabla of Object.keys(EXCEPCIONES)) expect(tablas, tabla).toContain(tabla)
  })
})
