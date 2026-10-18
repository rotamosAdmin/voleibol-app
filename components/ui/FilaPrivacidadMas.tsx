'use client'

import { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import BotonPrivacidad from '@/components/ui/BotonPrivacidad'

/**
 * Fila "Privacidad" de las pantallas "Más" de Admin y Entrenador — misma
 * anatomía que sus enlaces (icono, título, descripción, `ChevronRight`), pero
 * abre la política en una modal (feature #863).
 */
export default function FilaPrivacidadMas({ icono }: { icono: ReactNode }) {
  return (
    <BotonPrivacidad className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:bg-marfil">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club">{icono}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-body text-sm font-semibold text-ink">Privacidad</span>
        <span className="block truncate font-body text-xs text-text-secondary">Política de privacidad del club</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
    </BotonPrivacidad>
  )
}
