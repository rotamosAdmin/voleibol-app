import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

// Convención de la feature #1015 (docs/WORKFLOW.md §«Publicar una versión»):
// la versión publicada sale de `package.json`, y `package-lock.json` la repite
// dos veces. Si una versión se sube en un sitio y no en el otro, el bloque
// «Versión de la aplicación» de Ajustes › Identidad y `npm ci` dejan de decir
// lo mismo.

const leer = (fichero: string) => JSON.parse(readFileSync(join(process.cwd(), fichero), 'utf8'))

describe('versión de la aplicación', () => {
  it('es la misma en package.json y en package-lock.json', () => {
    const paquete = leer('package.json')
    const bloqueo = leer('package-lock.json')

    expect(paquete.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(bloqueo.version).toBe(paquete.version)
    expect(bloqueo.packages[''].version).toBe(paquete.version)
  })
})
