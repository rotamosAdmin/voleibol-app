import axe from 'axe-core'
import { expect } from 'vitest'

/**
 * Techdebt #905: pasa `axe-core` por un fragmento del DOM y falla con la lista
 * de infracciones (regla, elemento y ayuda). jsdom no calcula estilos ni
 * layout, así que `color-contrast` (que lee los colores pintados) no es
 * fiable aquí y se deja fuera; el contraste de los tokens se fija en
 * docs/DESIGN.md §2.
 */
export async function esperarSinInfraccionesAxe(contenedor: Element = document.body) {
  const { violations } = await axe.run(contenedor, { rules: { 'color-contrast': { enabled: false } } })
  const resumen = violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
  expect(resumen).toEqual([])
}
