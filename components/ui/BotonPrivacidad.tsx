'use client'

import { ReactNode, useState } from 'react'
import ModalPrivacidad from '@/components/ui/ModalPrivacidad'

type BotonPrivacidadProps = {
  className?: string
  title?: string
  children: ReactNode
}

/**
 * Botón que abre la política de privacidad en `ModalPrivacidad` (feature
 * #863). Sustituye al enlace a `/privacidad` en todos los accesos de la app:
 * pie del login, pie de Deportista/Familia, sidebar, `BottomNav`, "Más" y la
 * pantalla de acuse. Quien lo usa le da el aspecto (`className`).
 */
export default function BotonPrivacidad({ className, title, children }: BotonPrivacidadProps) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)} title={title} className={className}>
        {children}
      </button>
      {abierta && <ModalPrivacidad onCerrar={() => setAbierta(false)} />}
    </>
  )
}
