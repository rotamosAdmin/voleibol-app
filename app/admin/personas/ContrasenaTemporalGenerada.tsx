'use client'

import { useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'

/**
 * Contraseña temporal recién generada, mostrada una sola vez con botón de
 * copiar. Extraída de `ModalContrasenaTemporal` (feature #646) en la #647
 * para reutilizarla tal cual en las altas sin email (formularios de alta,
 * añadir tutor y crear la cuenta de un deportista). `children` son las
 * acciones que van junto a "Copiar" (p. ej. "Cerrar").
 */
export default function ContrasenaTemporalGenerada({ contrasena, children }: { contrasena: string; children?: ReactNode }) {
  const [copiada, setCopiada] = useState(false)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(contrasena)
      setCopiada(true)
    } catch {
      // Sin permiso de portapapeles: la contraseña sigue a la vista para copiarla a mano.
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p
        className="select-all rounded-lg border border-line bg-marfil px-3 py-2 text-center font-body text-lg tracking-wider text-ink"
        data-testid="contrasena-temporal"
      >
        {contrasena}
      </p>
      <p className="text-xs font-body text-text-secondary">No se volverá a mostrar.</p>
      <div className="flex justify-end gap-2">
        <SecondaryButton type="button" onClick={copiar} className="inline-flex items-center gap-1.5">
          <Copy size={16} aria-hidden="true" />
          {copiada ? 'Copiada' : 'Copiar'}
        </SecondaryButton>
        {children}
      </div>
    </div>
  )
}
