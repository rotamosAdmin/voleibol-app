import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #905: un control con `focus:outline-none` y como único aviso el
// cambio de color de un borde de 1 px no cumple WCAG 2.4.7 / 2.4.11. El foco
// de un campo se indica con la utilidad `foco-campo` (app/globals.css, docs/DESIGN.md
// §«Campos de formulario»); `focus:outline-none` solo queda en un contenedor
// que recibe el foco por código (`tabIndex={-1}`) y no es un control.

const RAICES = ['app', 'components', 'layout']

/** Contenedores no interactivos que reciben el foco por código (Modal y el título del modal de patrocinadores). */
const CON_TABINDEX_MENOS_UNO = ['components/ui/Modal.tsx', 'components/patrocinadores/BotonPatrocinadores.tsx']

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.tsx$/.test(nombre) ? [ruta] : []
  })
}

const FUENTES = RAICES.flatMap((raiz) => ficheros(join(process.cwd(), raiz))).map((ruta) => ({
  ruta: relative(process.cwd(), ruta).replace(/\\/g, '/'),
  texto: readFileSync(ruta, 'utf-8'),
}))

describe('foco visible en campos (techdebt #905)', () => {
  it('ningún control quita el contorno de foco con focus:outline-none', () => {
    const infractores = FUENTES.filter((f) => f.texto.includes('focus:outline-none') && !CON_TABINDEX_MENOS_UNO.includes(f.ruta)).map((f) => f.ruta)
    expect(infractores).toEqual([])
  })

  it('las excepciones siguen siendo contenedores con tabIndex={-1}', () => {
    for (const ruta of CON_TABINDEX_MENOS_UNO) {
      const fuente = FUENTES.find((f) => f.ruta === ruta)
      expect(fuente?.texto, ruta).toContain('tabIndex={-1}')
    }
  })

  it('un campo con focus:border-club lleva también foco-campo', () => {
    const infractores = FUENTES.filter((f) => f.texto.includes('focus:border-club') && !f.texto.includes('foco-campo')).map((f) => f.ruta)
    expect(infractores).toEqual([])
  })
})
