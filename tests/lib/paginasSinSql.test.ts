import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #967: las páginas y los layouts no llevan SQL (docs/ARCHITECTURE.md
// §Patrones). Cada consulta vive en `lib/<dominio>/` con su tipo de fila
// exportado, para poder reutilizarla desde una Server Action, probarla sin
// renderizar la página y agrupar las lecturas de la página
// (`conLecturasAgrupadas`). Busca cualquier `.query(` / `.query<…>(`, se
// llame como se llame el cliente.

const RAIZ = process.cwd()
const CONSULTA = /\.query\s*[<(]/

function ficherosDeRuta(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return ficherosDeRuta(ruta)
    return entrada.name === 'page.tsx' || entrada.name === 'layout.tsx' ? [ruta] : []
  })
}

describe('páginas sin SQL', () => {
  it('ninguna page.tsx ni layout.tsx de app/ lanza consultas: van en lib/<dominio>/', () => {
    const ficheros = ficherosDeRuta(join(RAIZ, 'app'))
    expect(ficheros.length).toBeGreaterThan(0)

    const infracciones = ficheros.flatMap((fichero) =>
      readFileSync(fichero, 'utf8')
        .split(/\r?\n/)
        .flatMap((linea, i) => (CONSULTA.test(linea) ? [`${relative(RAIZ, fichero)}:${i + 1}: ${linea.trim()}`] : []))
    )

    expect(infracciones).toEqual([])
  })
})
