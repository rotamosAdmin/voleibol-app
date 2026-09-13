import { screen } from '@testing-library/react'

// Los formularios de esta app (FormularioHorarioEquipo, FilaHorarioEquipo...)
// usan <label> puramente visual, sin `htmlFor`/`id` que lo asocie al campo
// (hermano en el mismo <div>) — por eso `getByLabelText` de Testing Library
// no sirve aquí. Estos helpers buscan el campo por el texto de su etiqueta
// vecina, que es como un usuario real identifica el campo en pantalla.

export function selectJuntoAEtiqueta(etiquetaTexto: string): HTMLSelectElement {
  const etiqueta = screen.getByText(etiquetaTexto)
  const select = etiqueta.parentElement?.querySelector('select')
  if (!select) throw new Error(`No se encontró un <select> junto a la etiqueta "${etiquetaTexto}"`)
  return select as HTMLSelectElement
}

export function inputJuntoAEtiqueta(etiquetaTexto: string): HTMLInputElement {
  const etiqueta = screen.getByText(etiquetaTexto)
  const input = etiqueta.parentElement?.querySelector('input')
  if (!input) throw new Error(`No se encontró un <input> junto a la etiqueta "${etiquetaTexto}"`)
  return input as HTMLInputElement
}

export function textareaJuntoAEtiqueta(etiquetaTexto: string): HTMLTextAreaElement {
  const etiqueta = screen.getByText(etiquetaTexto)
  const textarea = etiqueta.parentElement?.querySelector('textarea')
  if (!textarea) throw new Error(`No se encontró un <textarea> junto a la etiqueta "${etiquetaTexto}"`)
  return textarea as HTMLTextAreaElement
}
