import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #716: desde la feature #673 (Ajustes › Apariencia) la paleta del
// club redefine las variables de @theme, así que solo las utilidades de
// token (`border-line`, `bg-surface`, `text-text-secondary`…) siguen la
// paleta. Una clase de la paleta de Tailwind (`gray-300`, `blue-50`…) o un
// hex arbitrario (`border-[#DCEAD1]`) no — CLAUDE.md / docs/DESIGN.md §2.

const PALETA_TAILWIND =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const CLASE_PROHIBIDA = new RegExp(
  `\\b[a-z]+(?:-[a-z]+)*-(?:(?:${PALETA_TAILWIND})-\\d{2,3}|\\[#[0-9A-Fa-f]{3,8}\\])`,
  'g',
)

function archivosFuente(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return archivosFuente(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

describe('clases de color', () => {
  it('app/ y components/ solo usan tokens de @theme, nunca la paleta de Tailwind ni un hex arbitrario', () => {
    const raiz = process.cwd()
    const infracciones = ['app', 'components'].flatMap((dir) =>
      archivosFuente(join(raiz, dir)).flatMap((archivo) =>
        (readFileSync(archivo, 'utf8').match(CLASE_PROHIBIDA) ?? []).map(
          (clase) => `${relative(raiz, archivo)}: ${clase}`,
        ),
      ),
    )
    expect(infracciones).toEqual([])
  })
})
