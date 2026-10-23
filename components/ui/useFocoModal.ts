import { RefObject, useLayoutEffect } from 'react'

/** Atributo del botón «Cerrar» (`X`) de `Modal`: el foco inicial prefiere cualquier otro control. */
export const ATRIBUTO_CIERRE_MODAL = 'data-cierre-modal'

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function enfocables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(ENFOCABLES))
}

/** Modales que bloquean el scroll del fondo ahora mismo: el scroll se restaura al cerrarse el último. */
let bloqueos = 0
let overflowAnterior = ''

function bloquearScroll() {
  if (bloqueos++ === 0) {
    overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
}

function liberarScroll() {
  if (--bloqueos === 0) document.body.style.overflow = overflowAnterior
}

type Opciones = {
  /** `false` hasta que el diálogo está en el DOM (el portal solo se monta en el cliente). */
  activo: boolean
  /** Atrapa el Tab y bloquea el scroll del fondo: los paneles modales (`centro`, `superior`), no el lateral. */
  modal: boolean
  /** Solo el modal de arriba de la pila atrapa el Tab. */
  esElDeArriba: () => boolean
}

/**
 * Techdebt #905: gestión del foco de `Modal`. Al abrirse mueve el foco al
 * primer control del panel (o al propio panel si no hay ninguno, salvo que un
 * `autoFocus` ya lo haya puesto dentro), mientras está abierto lo mantiene
 * dentro con Tab / Mayús+Tab y bloquea el scroll de la página de detrás, y al
 * cerrarse lo devuelve al elemento que lo tenía (el botón que abrió el modal).
 */
export function useFocoModal(panel: RefObject<HTMLElement | null>, { activo, modal, esElDeArriba }: Opciones) {
  useLayoutEffect(() => {
    const elemento = panel.current
    if (!activo || !elemento) return

    const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null

    if (!elemento.contains(document.activeElement)) {
      const controles = enfocables(elemento)
      const inicial = controles.find((c) => !c.hasAttribute(ATRIBUTO_CIERRE_MODAL)) ?? controles[0] ?? elemento
      inicial.focus()
    }
    if (modal) bloquearScroll()

    function alPulsarTab(evento: KeyboardEvent) {
      if (!modal || evento.key !== 'Tab' || !elemento || !esElDeArriba()) return
      const controles = enfocables(elemento)
      const primero = controles[0]
      const ultimo = controles[controles.length - 1]
      if (!primero || !ultimo) {
        evento.preventDefault()
        elemento.focus()
        return
      }
      const activoAhora = document.activeElement
      const fuera = !elemento.contains(activoAhora)
      if (evento.shiftKey && (fuera || activoAhora === primero || activoAhora === elemento)) {
        evento.preventDefault()
        ultimo.focus()
      } else if (!evento.shiftKey && (fuera || activoAhora === ultimo)) {
        evento.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alPulsarTab)

    return () => {
      document.removeEventListener('keydown', alPulsarTab)
      if (modal) liberarScroll()
      if (origen?.isConnected) origen.focus()
    }
    // `esElDeArriba` y `modal` no cambian durante la vida del diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo])
}
