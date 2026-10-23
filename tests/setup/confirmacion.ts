import { expect } from 'vitest'
import { fireEvent, waitFor, within } from '@testing-library/react'

// Techdebt #904: las confirmaciones son un `ModalConfirmacion` (el último
// diálogo abierto), no el `confirm()` del navegador. Estos ayudantes hacen lo
// que antes hacía `vi.stubGlobal('confirm', …)` + `expect(confirm)…`.

function dialogoDeConfirmacion(): HTMLElement | null {
  const dialogos = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'))
  const ultimo = dialogos[dialogos.length - 1]
  return ultimo?.querySelector('.whitespace-pre-line') ? ultimo : null
}

/** ¿Hay una confirmación abierta ahora mismo? (sustituye a `expect(confirm).toHaveBeenCalled()` en negativo). */
export function hayConfirmacion(): boolean {
  return dialogoDeConfirmacion() !== null
}

/** Texto de la pregunta de la confirmación abierta (sustituye a `expect(confirm).toHaveBeenCalledWith(texto)`). */
export async function mensajeDeConfirmacion(): Promise<string> {
  return waitFor(() => {
    const dialogo = dialogoDeConfirmacion()
    if (!dialogo) throw new Error('No hay ninguna confirmación abierta')
    return dialogo.querySelector('.whitespace-pre-line')?.textContent ?? ''
  })
}

/** Pulsa el botón que confirma (`true`) o «Cancelar» (`false`) — sustituye a `confirm = vi.fn(() => acepta)`. */
export async function responderConfirmacion(acepta: boolean): Promise<void> {
  await mensajeDeConfirmacion()
  const dialogo = dialogoDeConfirmacion()!
  const botones = within(dialogo).getAllByRole('button')
  const nombreDe = (b: HTMLElement) => b.getAttribute('aria-label') ?? b.textContent ?? ''
  const boton = acepta ? botones.find((b) => !['Cancelar', 'Cerrar'].includes(nombreDe(b))) : botones.find((b) => nombreDe(b) === 'Cancelar')
  fireEvent.click(boton!)
  await waitFor(() => expect(dialogoDeConfirmacion()).toBeNull())
}
