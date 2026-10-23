import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #897: toda columna numérica (contadores, duraciones, dorsales,
// marcadores…) tiene un CHECK con su rango en la base, no solo en el código:
// así se cumple también en las escrituras que se saltan la Server Action
// (docs/DATABASE.md §«Restricciones de integridad»). Una columna numérica
// nueva sin CHECK hace fallar este test, salvo las exenciones de abajo.
//
// Lee docs/schema.sql (CI comprueba que coincide con las migraciones).
// pg_dump escribe los CHECK validados dentro de su `CREATE TABLE`.

/** Tablas que copian datos de la federación tal cual llegan: un CHECK haría fallar la sincronización. */
const TABLAS_DE_LA_FEDERACION = ['clasificaciones', 'partidos_competicion']

/** Columnas sueltas sin CHECK, `tabla.columna`, con su motivo. */
const EXCEPCIONES: Record<string, string> = {}

const esquema = readFileSync(join(process.cwd(), 'docs/schema.sql'), 'utf8').replace(/\r\n/g, '\n')

type Columna = { tabla: string; columna: string; conCheck: boolean }

function columnasNumericas(): Columna[] {
  const resultado: Columna[] = []
  for (const [, tabla, cuerpo] of esquema.matchAll(/^CREATE TABLE IF NOT EXISTS "public"\."(\w+)" \(\n([\s\S]*?)\n\);/gm)) {
    const checks = [...cuerpo.matchAll(/CONSTRAINT "[^"]+" CHECK (.*)$/gm)].map((m) => m[1]).join('\n')
    for (const [, columna] of cuerpo.matchAll(/^ {4}"(\w+)" (?:smallint|integer|bigint|numeric)\b/gm)) {
      resultado.push({ tabla, columna, conCheck: checks.includes(`"${columna}"`) })
    }
  }
  return resultado
}

function estaExenta({ tabla, columna }: Columna): boolean {
  if (columna === 'id' || columna.endsWith('_id')) return true // identificadores, no cantidades
  if (columna === 'orden') return true // posición en una lista, la reasigna la app al reordenar
  return TABLAS_DE_LA_FEDERACION.includes(tabla) || `${tabla}.${columna}` in EXCEPCIONES
}

describe('columnas numéricas con CHECK', () => {
  const columnas = columnasNumericas()

  it('lee las columnas numéricas de docs/schema.sql', () => {
    expect(columnas.length).toBeGreaterThan(50)
    expect(columnas).toContainEqual(expect.objectContaining({ tabla: 'sesiones', columna: 'balones_perdidos' }))
  })

  it('toda columna numérica no exenta tiene un CHECK que la menciona', () => {
    const sinCheck = columnas.filter((c) => !estaExenta(c) && !c.conCheck).map((c) => `${c.tabla}.${c.columna}`)
    expect(sinCheck).toEqual([])
  })

  it('las excepciones siguen existiendo y siguen sin CHECK', () => {
    for (const clave of Object.keys(EXCEPCIONES)) {
      const columna = columnas.find((c) => `${c.tabla}.${c.columna}` === clave)
      expect(columna, clave).toBeDefined()
      expect(columna?.conCheck, clave).toBe(false)
    }
  })
})
