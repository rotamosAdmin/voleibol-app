'use client'

import type { ReactNode } from 'react'
import { ChevronDown, Funnel, X } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'

/**
 * Barra plegada de unos filtros en móvil (feature #741, mockup
 * `docs/mockups/matches/FiltroPartidos_Collapsed_Mobile.png`): embudo,
 * `texto` ("Filtros (n)", "Equipos (k de N)") y `ChevronDown`, a todo el
 * ancho y pulsable entera. Abre su `PanelFiltrosMovil`. Extraída de
 * `FiltrosPartidosMovil` en la feature #743 para reutilizarla en la pestaña
 * Clasificación (`ListaClasificaciones`).
 */
export function BarraFiltrosMovil({ texto, onAbrir }: { texto: string; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-haspopup="dialog"
      className="flex h-12 w-full items-center gap-3 rounded-lg bg-club/5 px-4 font-body text-[15px] font-medium text-club"
    >
      <Funnel size={20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      {texto}
      <ChevronDown size={20} strokeWidth={1.75} className="ml-auto shrink-0 text-ink" aria-hidden="true" />
    </button>
  )
}

type PanelFiltrosMovilProps = {
  /** Rótulo de la cabecera y nombre accesible del diálogo. */
  titulo: string
  /** Cierra sin aplicar (`X`, Escape o pulsar fuera). */
  onCerrar: () => void
  onAplicar: () => void
  /** Acción a la izquierda de "Aplicar" (p. ej. "Limpiar filtros"); sin ella, "Aplicar" va solo a la derecha. */
  accionSecundaria?: ReactNode
  children: ReactNode
}

/**
 * Panel de unos filtros en móvil (feature #741, mockup
 * `docs/mockups/matches/FiltroPartidos_Expanded_Mobile.png`): `Modal`
 * anclado arriba con cabecera embudo · `titulo` · `X` y, al pie,
 * [`accionSecundaria`] y "Aplicar". Quien lo usa guarda los cambios como
 * provisionales y solo los aplica en `onAplicar`. Extraído de
 * `FiltrosPartidosMovil` en la feature #743 (ver `BarraFiltrosMovil`).
 */
export default function PanelFiltrosMovil({ titulo, onCerrar, onAplicar, accionSecundaria, children }: PanelFiltrosMovilProps) {
  return (
    <Modal
      titulo={titulo}
      onCerrar={onCerrar}
      posicion="superior"
      cabecera={
        <div className="mb-4 flex items-center gap-3">
          <Funnel size={24} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h2 className="font-body text-lg font-bold text-ink">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="-mr-2 ml-auto flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-marfil"
          >
            <X size={24} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      }
    >
      {children}

      <div className={`mt-5 flex items-center gap-4 ${accionSecundaria ? 'justify-between' : 'justify-end'}`}>
        {accionSecundaria}
        <PrimaryButton type="button" onClick={onAplicar} className="flex min-w-[9rem] items-center justify-center gap-2">
          <Funnel size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          Aplicar
        </PrimaryButton>
      </div>
    </Modal>
  )
}
