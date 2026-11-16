'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

type OpcionSelectorMultiple = { value: string; label: string }

type SelectorMultipleProps = {
  /** Nombre accesible del grupo de casillas. */
  etiqueta: string
  opciones: readonly OpcionSelectorMultiple[]
  /** Valores marcados. */
  valor: readonly string[]
  /** Los valores marcados tras el cambio, en el orden de `opciones`. */
  onCambiar: (valor: string[]) => void
  /** Clase del campo: la del `<select>` de `FilterBar` (`CLASE_SELECT_FILTRO` o `CLASE_SELECT_FILTRO_BLOQUE`); no hay una por defecto para no copiarla aquí. */
  claseCampo?: string
  /** Con `true`, al menos una opción queda marcada: la última no se puede desmarcar. */
  alMenosUna?: boolean
}

function resumen(opciones: readonly OpcionSelectorMultiple[], valor: readonly string[]): string {
  if (valor.length === opciones.length) return 'Todos'
  return opciones.filter((o) => valor.includes(o.value)).map((o) => o.label).join(', ')
}

/**
 * Selección múltiple con casillas (feature #1088: «Tipo de liga» de Partidos).
 * Mismo campo de 44 px con borde de 1 px y radio de 8 px que los `<select>` de
 * `FilterBar`, sin píldoras; las casillas son las nativas `accent-club` de
 * `ListaClasificaciones`. El campo muestra el resumen de lo marcado y, al
 * pulsarlo, abre un popover con una casilla por opción. Escape lo cierra
 * (devuelve el foco al campo) sin llegar al modal que lo contenga, y pulsar
 * fuera también.
 */
export default function SelectorMultiple({
  etiqueta,
  opciones,
  valor,
  onCambiar,
  claseCampo = '',
  alMenosUna = true,
}: SelectorMultipleProps) {
  const [abierto, setAbierto] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLButtonElement>(null)
  const idPopover = useId()

  useEffect(() => {
    if (!abierto) return
    function alPulsarFuera(e: PointerEvent) {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false)
    }
    function alTeclear(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      // En captura y sin dejarla pasar: dentro de un modal (panel de filtros en móvil), Escape cierra solo el popover.
      e.stopPropagation()
      setAbierto(false)
      campo.current?.focus()
    }
    document.addEventListener('pointerdown', alPulsarFuera)
    document.addEventListener('keydown', alTeclear, true)
    return () => {
      document.removeEventListener('pointerdown', alPulsarFuera)
      document.removeEventListener('keydown', alTeclear, true)
    }
  }, [abierto])

  function alternar(opcion: string) {
    const marcada = valor.includes(opcion)
    if (marcada && alMenosUna && valor.length === 1) return
    const marcados = marcada ? valor.filter((v) => v !== opcion) : [...valor, opcion]
    onCambiar(opciones.filter((o) => marcados.includes(o.value)).map((o) => o.value))
  }

  const casillas = opciones.map((opcion) => {
    const marcada = valor.includes(opcion.value)
    const ultima = alMenosUna && marcada && valor.length === 1
    return (
      <label
        key={opcion.value}
        title={ultima ? 'Debe quedar al menos una opción marcada' : undefined}
        className={`flex min-h-11 items-center gap-3 px-3 font-body text-sm ${ultima ? 'cursor-not-allowed text-text-secondary' : 'cursor-pointer text-ink hover:bg-marfil'}`}
      >
        <input type="checkbox" className="h-4 w-4 accent-club" checked={marcada} disabled={ultima} onChange={() => alternar(opcion.value)} />
        {opcion.label}
      </label>
    )
  })

  return (
    <div ref={contenedor} className="relative">
      <button
        ref={campo}
        type="button"
        aria-label={`${etiqueta}: ${resumen(opciones, valor)}`}
        aria-haspopup="true"
        aria-expanded={abierto}
        aria-controls={abierto ? idPopover : undefined}
        onClick={() => setAbierto((a) => !a)}
        className={`flex items-center justify-between gap-2 text-left ${claseCampo}`}
      >
        <span className="truncate">{resumen(opciones, valor)}</span>
        <ChevronDown size={16} strokeWidth={1.75} className="shrink-0 text-ink" aria-hidden="true" />
      </button>
      {abierto && (
        <div
          id={idPopover}
          role="group"
          aria-label={etiqueta}
          className="absolute left-0 top-full z-30 mt-1 min-w-full w-max overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-md"
        >
          {casillas}
        </div>
      )}
    </div>
  )
}
