import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #896: toda clave foránea lleva un índice que empiece por sus
// columnas, salvo las excepciones de abajo (docs/DATABASE.md §«Índices de las
// claves foráneas»). Sin él, cada borrado del padre recorre la tabla hija
// entera una vez por fila borrada, y los filtros por esa columna también.
//
// Lee docs/schema.sql (CI comprueba que coincide con las migraciones). Un
// índice parcial solo cuenta si su condición es `"<columna de la FK>" IS NOT
// NULL`: Postgres la deduce de `columna = $1`, la búsqueda que hace al borrar
// el padre. Con cualquier otra condición no sirve.

/** Tablas de catálogo: unas decenas de filas que no crecen con la actividad. */
const TABLAS_CATALOGO = [
  'canchas',
  'pabellones',
  'configuracion_alertas',
  'temporadas',
  'horarios_planificados',
  'horarios_ocurrencias_canceladas',
  'liga_pabellones',
]

/** FK sueltas sin índice, `tabla.columnas`, con su motivo. */
const EXCEPCIONES: Record<string, string> = {
  'aceptaciones_textos_legales.texto_legal_id': 'los textos legales no se borran y no se filtra por esta columna sola',
}

type ClaveForanea = { tabla: string; columnas: string[]; referencia: string }

const esquema = readFileSync(join(process.cwd(), 'docs/schema.sql'), 'utf8').replace(/\r\n/g, '\n')

function columnas(lista: string): string[] {
  return lista.split(',').map((c) => c.trim().replace(/"/g, ''))
}

type Indice = { columnas: string[]; noNulo: string | null; parcial: boolean }

function indicesPorTabla(): Map<string, Indice[]> {
  const indices = new Map<string, Indice[]>()
  const anadir = (tabla: string, indice: Indice) => indices.set(tabla, [...(indices.get(tabla) ?? []), indice])
  for (const m of esquema.matchAll(/^CREATE (?:UNIQUE )?INDEX "[^"]+" ON "public"\."(\w+)" USING "\w+" \((.*?)\)(?: WHERE (.*))?;$/gm)) {
    const noNulo = m[3]?.match(/^\("(\w+)" IS NOT NULL\)$/)?.[1] ?? null
    anadir(m[1], { columnas: columnas(m[2]), noNulo, parcial: m[3] !== undefined })
  }
  for (const m of esquema.matchAll(/ALTER TABLE ONLY "public"\."(\w+)"\s+ADD CONSTRAINT "[^"]+" (?:PRIMARY KEY|UNIQUE(?: NULLS NOT DISTINCT)?) \(([^)]*)\)/g)) {
    anadir(m[1], { columnas: columnas(m[2]), noNulo: null, parcial: false })
  }
  return indices
}

function clavesForaneas(): ClaveForanea[] {
  return [...esquema.matchAll(/ALTER TABLE ONLY "public"\."(\w+)"\s+ADD CONSTRAINT "[^"]+" FOREIGN KEY \(([^)]*)\) REFERENCES "public"\."(\w+)"/g)].map(
    (m) => ({ tabla: m[1], columnas: columnas(m[2]), referencia: m[3] })
  )
}

const clave = (fk: ClaveForanea) => `${fk.tabla}.${fk.columnas.join(',')}`

function estaExenta(fk: ClaveForanea): boolean {
  if (fk.referencia === 'clubes' && clave(fk) === `${fk.tabla}.club_id`) return true // un club por base: la fila no se borra
  return TABLAS_CATALOGO.includes(fk.tabla) || clave(fk) in EXCEPCIONES
}

function tieneIndice(fk: ClaveForanea, indices: Map<string, Indice[]>): boolean {
  return (indices.get(fk.tabla) ?? []).some(
    (indice) =>
      fk.columnas.every((c, i) => indice.columnas[i] === c) &&
      (!indice.parcial || (indice.noNulo !== null && fk.columnas.includes(indice.noNulo)))
  )
}

describe('claves foráneas con índice', () => {
  const indices = indicesPorTabla()
  const fks = clavesForaneas()

  it('lee las claves foráneas de docs/schema.sql', () => {
    expect(fks.length).toBeGreaterThan(100)
  })

  it('toda FK tiene un índice que empieza por sus columnas o está en las excepciones (docs/DATABASE.md)', () => {
    const sinIndice = fks.filter((fk) => !estaExenta(fk) && !tieneIndice(fk, indices)).map(clave)
    expect(sinIndice).toEqual([])
  })

  it('cada excepción corresponde a una FK que existe y sigue sin índice', () => {
    const obsoletas = Object.keys(EXCEPCIONES).filter((c) => {
      const fk = fks.find((f) => clave(f) === c)
      return !fk || tieneIndice(fk, indices)
    })
    expect(obsoletas).toEqual([])
  })
})
