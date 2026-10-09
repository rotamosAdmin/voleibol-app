'use client'

import { useEffect } from 'react'

/**
 * Aviso al salir de una pestaña de Ajustes con cambios sin guardar
 * (Identidad, feature #672; Apariencia, feature #673): cerrar o recargar la
 * pestaña del navegador (beforeunload) y cualquier enlace interno de la app
 * (sidebar, pestañas de Ajustes). Capturado en `document` antes de que
 * `next/link` navegue: si se cancela, `preventDefault` hace que Link no
 * haga nada.
 */
export function useAvisoCambiosSinGuardar(hayCambios: boolean, aviso: string) {
  useEffect(() => {
    if (!hayCambios) return
    function alDescargar(evento: BeforeUnloadEvent) {
      evento.preventDefault()
    }
    function alPulsar(evento: MouseEvent) {
      const enlace = (evento.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!enlace || enlace.target === '_blank' || evento.defaultPrevented) return
      const destino = new URL(enlace.href, window.location.href)
      if (destino.origin !== window.location.origin || destino.pathname === window.location.pathname) return
      if (!window.confirm(aviso)) {
        evento.preventDefault()
        evento.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', alDescargar)
    document.addEventListener('click', alPulsar, true)
    return () => {
      window.removeEventListener('beforeunload', alDescargar)
      document.removeEventListener('click', alPulsar, true)
    }
  }, [hayCambios, aviso])
}
