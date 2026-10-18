'use client'

import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import ResultadosJornadaModal from './ResultadosJornadaModal'
import { useCargarResultadosJornada } from './ProveedorAnalisisRival'

type EnlaceResultadosJornadaProps = {
  partidoId: string
  /** Solo un partido de una competición sincronizada y con jornada tiene resto de jornada que mostrar. */
  competicionId: string | null | undefined
  jornada: string | null
  /**
   * `detalle`: bajo «Ver acta» en el detalle de un partido jugado.
   * `fila`: bajo «Acta» en una fila de resultado, más pequeño y con el texto
   * recortado («Resultados jornada») para la columna estrecha de la derecha.
   */
  variante?: 'fila' | 'detalle'
  className?: string
}

/**
 * «Resultados de la jornada» (feature #868): bajo «Ver acta» en el detalle de
 * un partido jugado, abre `ResultadosJornadaModal` encima. Mismo aspecto que
 * `EnlaceActa` en su variante `detalle`, pero es un botón (abre un modal, no
 * un enlace externo). No se pinta sin competición sincronizada, sin jornada o
 * sin `ProveedorAnalisisRival` por encima.
 */
export default function EnlaceResultadosJornada({ partidoId, competicionId, jornada, variante = 'detalle', className = '' }: EnlaceResultadosJornadaProps) {
  const [abierto, setAbierto] = useState(false)
  const cargar = useCargarResultadosJornada()
  if (!cargar || !competicionId || !jornada?.trim()) return null
  const detalle = variante === 'detalle'

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        title="Resultados del resto de la jornada"
        className={`shrink-0 rounded-lg font-body font-medium text-club hover:underline ${
          detalle ? 'inline-flex min-h-11 items-center gap-1 px-2 text-sm' : 'inline-block min-h-7 px-2 py-1 text-right text-xs leading-tight'
        } ${className}`}
      >
        {/* En la fila, icono y primera palabra no se separan (nowrap) y el texto se alinea a la derecha como «Acta»: «jornada» baja si no cabe. */}
        {detalle ? (
          <>
            <ListChecks size={16} strokeWidth={1.75} aria-hidden="true" />
            Resultados de la jornada
          </>
        ) : (
          <>
            <span className="whitespace-nowrap">
              <ListChecks size={14} strokeWidth={1.75} className="mr-1 inline-block align-[-2px]" aria-hidden="true" />
              Resultados
            </span>{' '}
            jornada
          </>
        )}
        {!detalle && <span className="sr-only"> (resto de encuentros de la jornada)</span>}
      </button>
      {abierto && <ResultadosJornadaModal partidoId={partidoId} cargar={cargar} onCerrar={() => setAbierto(false)} />}
    </>
  )
}
