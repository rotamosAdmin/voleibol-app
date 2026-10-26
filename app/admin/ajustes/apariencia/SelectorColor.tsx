'use client'

import { useRef } from 'react'
import { Pipette, TriangleAlert } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import { normalizarHex } from '@/lib/paletaClub'

type SelectorColorProps = {
  id: string
  etiqueta: string
  uso: string
  /** Lo escrito en el campo, tal cual (puede estar a medias o no ser válido). */
  valor: string
  onCambiar: (valor: string) => void
  /** Formato o contraste de texto: impide guardar. */
  error?: string
  /** Contraste de controles/bordes por debajo de 3:1: solo avisa. */
  avisos?: string[]
  /** `false`: el color es opcional (sin asterisco; vacío = sin color). */
  obligatorio?: boolean
}

type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> }

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface pl-3 pr-11 text-sm font-body uppercase text-ink focus:border-club foco-campo'

/**
 * Un color de la paleta (feature #673, mockup
 * `docs/mockups/adjustments/Apariencia_Desktop.png`): muestra del color
 * (abre el selector nativo), campo hexadecimal y `Pipette` — el
 * cuentagotas del navegador si lo tiene (EyeDropper, Chromium), si no, el
 * mismo selector nativo que la muestra.
 */
export default function SelectorColor({ id, etiqueta, uso, valor, onCambiar, error, avisos = [], obligatorio = true }: SelectorColorProps) {
  const selector = useRef<HTMLInputElement>(null)
  const hex = normalizarHex(valor)

  async function cuentagotas() {
    const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper
    if (!EyeDropper) {
      abrirSelector()
      return
    }
    try {
      const { sRGBHex } = await new EyeDropper().open()
      onCambiar(normalizarHex(sRGBHex) ?? sRGBHex)
    } catch {
      // Cancelado con Esc: no cambia nada.
    }
  }

  function abrirSelector() {
    const input = selector.current
    if (!input) return
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker()
        return
      } catch {
        // Sin gesto de usuario reconocido: se cae al click.
      }
    }
    input.click()
  }

  return (
    <div className="flex flex-col gap-2">
      <FormField label={obligatorio ? `${etiqueta} *` : etiqueta} htmlFor={id} error={error} helper={uso}>
        <div className="flex items-center gap-2">
          <label
            className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-line"
            style={{ backgroundColor: hex ?? undefined }}
            title={`Elegir ${etiqueta.toLowerCase()}`}
          >
            <input
              ref={selector}
              type="color"
              value={(hex ?? '#000000').toLowerCase()}
              onChange={(e) => onCambiar(e.target.value.toUpperCase())}
              aria-label={`Selector de ${etiqueta.toLowerCase()}`}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <div className="relative min-w-0 flex-1">
            <input
              id={id}
              type="text"
              value={valor}
              maxLength={7}
              required={obligatorio}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!!error}
              onChange={(e) => onCambiar(e.target.value)}
              onBlur={() => hex && hex !== valor && onCambiar(hex)}
              className={`${CLASE_CAMPO} ${error ? 'border-danger' : 'border-line'}`}
            />
            <button
              type="button"
              onClick={cuentagotas}
              aria-label={`Cuentagotas: ${etiqueta.toLowerCase()}`}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-text-secondary hover:text-club"
            >
              <Pipette size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </FormField>
      {avisos.map((aviso) => (
        <p key={aviso} className="flex items-start gap-2 text-xs font-body text-text-secondary">
          <TriangleAlert size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          {aviso}
        </p>
      ))}
    </div>
  )
}
