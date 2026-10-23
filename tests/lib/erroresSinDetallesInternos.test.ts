import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #894: el `message` de un error de `pg` lleva nombres de tablas,
// restricciones y a veces valores (`Key (email)=(ana@…) already exists`). Una
// Server Action o una ruta no lo devuelve al cliente: usa `accionConPermiso` /
// `traducirErrorBD` (lib/actions/), que traducen el error y registran solo su
// código. Este test falla si un fichero `'use server'` o una ruta de
// `app/api/` vuelve a concatenar `.message` en una respuesta.
//
// Tampoco se vuelca el error de `pg` entero en los logs (lleva `detail` y los
// parámetros de la consulta): `console.error(texto, datosSeguros(error))`.

const RAIZ = process.cwd()

/** `console.error('texto', error)`: el error entero, no `datosSeguros(error)`. */
const LOG_COMPLETO = /console\.error\([^)\n]*,\s*(?:error|err|e|errorInsercion|errorSubida)\s*\)/
/** `error: … .message`, `'texto' + (e as Error).message` o `${e.message}` en una plantilla. */
const FUGA = /error:[^\n]*\.message\b|['"`]\s*\+\s*\(?[\w\s]*\)?\.message\b|\$\{[^}\n]*\.message\}/

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

function esAccionORuta(ruta: string, fuente: string): boolean {
  const relativa = relative(RAIZ, ruta).replace(/\\/g, '/')
  return /^(\s*['"]use server['"])/m.test(fuente.slice(0, 200)) || /^app\/api\/.*\/route\.ts$/.test(relativa)
}

describe('respuestas y logs sin detalles internos de la base de datos', () => {
  const ficherosAccion = [...ficheros(join(RAIZ, 'app')), ...ficheros(join(RAIZ, 'lib'))].flatMap((ruta) => {
    const fuente = readFileSync(ruta, 'utf8')
    return esAccionORuta(ruta, fuente) ? [{ nombre: relative(RAIZ, ruta).replace(/\\/g, '/'), fuente }] : []
  })

  it('ninguna Server Action ni ruta de app/api devuelve `.message` al cliente', () => {
    expect(ficherosAccion.filter((f) => FUGA.test(f.fuente)).map((f) => f.nombre)).toEqual([])
  })

  it('ninguna Server Action ni ruta de app/api vuelca el error entero en los logs', () => {
    expect(ficherosAccion.filter((f) => LOG_COMPLETO.test(f.fuente)).map((f) => f.nombre)).toEqual([])
  })
})
