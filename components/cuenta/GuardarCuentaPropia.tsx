'use client'

import { Info, RotateCcw, Save } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { EstadoCuentaPropia } from './useCuentaPropia'

/**
 * Línea informativa sobre "Guardar cambios" (cambios pendientes o el
 * resultado del último guardado) — features #675 y #723.
 */
export function AvisoCambiosCuenta({ estado, className = '' }: { estado: EstadoCuentaPropia; className?: string }) {
  const { hayCambios, resultado } = estado
  return (
    <div className={`flex flex-col gap-1 rounded-lg bg-marfil px-3 py-2 ${className}`} aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-body text-text-secondary">
        <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
        {hayCambios ? (
          <span className="font-medium text-ink">Tienes cambios sin guardar.</span>
        ) : (
          'Los cambios de tus datos se guardarán al hacer clic en "Guardar cambios".'
        )}
      </p>
      {resultado && (
        <p role={resultado.ok ? 'status' : 'alert'} className={`text-sm font-body ${resultado.ok ? 'text-success' : 'text-danger'}`}>
          {resultado.texto}
        </p>
      )}
    </div>
  )
}

/** "Descartar cambios" / "Guardar cambios" de la cuenta propia — features #675 y #723. */
export function BotonesGuardarCuenta({ estado, className = '' }: { estado: EstadoCuentaPropia; className?: string }) {
  const { hayCambios, guardando, descartar, guardar } = estado
  return (
    <div className={`flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end sm:gap-3 ${className}`}>
      <SecondaryButton
        type="button"
        onClick={descartar}
        disabled={!hayCambios || guardando}
        className="inline-flex items-center justify-center gap-2 text-sm"
      >
        <RotateCcw size={16} aria-hidden="true" />
        Descartar cambios
      </SecondaryButton>
      <PrimaryButton
        type="button"
        onClick={guardar}
        disabled={!hayCambios || guardando}
        className="inline-flex items-center justify-center gap-2 text-sm"
      >
        <Save size={16} aria-hidden="true" />
        {guardando ? 'Guardando…' : 'Guardar cambios'}
      </PrimaryButton>
    </div>
  )
}
