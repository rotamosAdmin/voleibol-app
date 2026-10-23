import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #913: reglas de la base que viven en un solo sitio
// (docs/DATABASE.md §«Convenciones para tablas nuevas» y §«Pabellón
// efectivo»). Este test falla si el código las vuelve a copiar:
// - el pabellón de un evento se calcula con `pabellon_efectivo()`, nunca con
//   `coalesce(<cancha>.pabellon_id, <evento>.pabellon_id)` ni al revés;
// - `updated_at`/`actualizado_en` los mantiene el trigger
//   `fijar_updated_at`: ningún UPDATE los pone a mano;
// - una incidencia se da de alta con `crear_incidencia()` (operación y
//   detalle a la vez, techdebt #996), nunca con un INSERT suelto en
//   `incidencias`.

const RAICES = ['app', 'lib', 'components', 'layout']

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.(ts|tsx)$/.test(nombre) ? [ruta] : []
  })
}

const FUENTES = RAICES.flatMap((raiz) => ficheros(join(process.cwd(), raiz))).map((ruta) => ({
  ruta: relative(process.cwd(), ruta).replace(/\\/g, '/'),
  texto: readFileSync(ruta, 'utf-8'),
}))

function infractores(patron: RegExp): string[] {
  return FUENTES.filter((f) => patron.test(f.texto)).map((f) => f.ruta)
}

describe('estructura de la base en un solo sitio', () => {
  it('nadie calcula el pabellón efectivo a mano', () => {
    expect(infractores(/coalesce\(\s*[\w.]*pabellon_id\s*,\s*[\w.(]*\s*(select\b[^)]*)?pabellon_id/i)).toEqual([])
  })

  it('nadie escribe updated_at / actualizado_en a mano', () => {
    expect(infractores(/\b(updated_at|actualizado_en)\s*=\s*now\(\)/i)).toEqual([])
  })

  it('nadie da de alta una incidencia sin crear_incidencia()', () => {
    expect(infractores(/insert\s+into\s+incidencias\b/i)).toEqual([])
  })
})
