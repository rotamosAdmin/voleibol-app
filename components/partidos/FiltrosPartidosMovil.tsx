'use client'

import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import PanelFiltrosMovil, { BarraFiltrosMovil } from '@/components/ui/PanelFiltrosMovil'
import { CampoFilterBar, CLASE_SELECT_FILTRO_BLOQUE, valorSinFiltrar } from '@/components/ui/FilterBar'
import SelectorMultiple from '@/components/ui/SelectorMultiple'
import type { IntervaloPartidos } from '@/lib/partidos/intervaloPartidos'

const TODOS = 'todos'

type FiltroMovil = { id: string; etiqueta: string; opciones: readonly { value: string; label: string }[]; multiple?: boolean }

type FiltrosPartidosMovilProps = {
  /** Periodo mostrado: con Jornada, el filtro Jornada no se ofrece (la jornada se recorre en `periodo`). */
  intervalo: IntervaloPartidos
  /**
   * Feature #810: selector de periodo y su navegación (`‹ Semana ›`,
   * `‹ Mes ›`, `‹ Jornada N ›` con «Hoy», o «Temporada X»). Va fuera del
   * panel, bajo la barra, y actúa al momento: el panel es solo para filtros.
   */
  periodo: ReactNode
  /** Los mismos filtros que la `FilterBar` de escritorio, con Jornada; vacío sin temporada activa (sin barra). */
  filtros: readonly FiltroMovil[]
  valores: Record<string, string>
  resultados?: number
  /** "Aplicar": los valores de todos los filtros. */
  onAplicar: (valores: Record<string, string>) => void
}

/**
 * Filtros del módulo Partidos en móvil (feature #741, mockups
 * `docs/mockups/matches/FiltroPartidos_Collapsed_Mobile.png` y
 * `FiltroPartidos_Expanded_Mobile.png`): barra plegada "Filtros (n)" que
 * abre los mismos filtros que la `FilterBar` de escritorio en un `Modal`
 * anclado arriba. Lo que se cambia en el panel es provisional hasta
 * "Aplicar"; cerrarlo lo descarta. Barra y panel son
 * `BarraFiltrosMovil`/`PanelFiltrosMovil` (feature #743, compartidos con la
 * pestaña Clasificación).
 *
 * Feature #810: el periodo y su navegación (`periodo`) quedan fuera del
 * panel, bajo la barra, así "Filtros (n)" cuenta solo filtros y se recorren
 * semanas, meses o jornadas sin abrirlo.
 */
export default function FiltrosPartidosMovil({ intervalo, periodo, filtros, valores, resultados, onAplicar }: FiltrosPartidosMovilProps) {
  const [borrador, setBorrador] = useState<Record<string, string> | null>(null)
  // Con Jornada, la jornada vista no es un filtro (feature #807).
  const visibles = filtros.filter((f) => !(f.id === 'jornada' && intervalo === 'jornada'))
  const activos = visibles.filter((f) => (valores[f.id] ?? valorSinFiltrar(f)) !== valorSinFiltrar(f)).length

  function aplicar() {
    if (borrador) onAplicar(borrador)
    setBorrador(null)
  }

  return (
    <div className="flex flex-col gap-3">
      {visibles.length > 0 && <BarraFiltrosMovil texto={`Filtros (${activos})`} onAbrir={() => setBorrador({ ...valores })} />}

      {periodo}

      {resultados !== undefined && <p className="font-body text-sm text-text-secondary">{resultados} resultados</p>}

      {borrador && (
        <PanelFiltrosMovil
          titulo="Filtros"
          onCerrar={() => setBorrador(null)}
          onAplicar={aplicar}
          accionSecundaria={
            <button
              type="button"
              onClick={() => setBorrador(Object.fromEntries(filtros.map((f) => [f.id, valorSinFiltrar(f)])))}
              className="flex h-11 items-center gap-2 font-body text-[15px] font-medium text-club hover:underline"
            >
              <RotateCcw size={20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              Limpiar filtros
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            {visibles.map((filtro) => (
              <CampoFilterBar key={filtro.id} etiqueta={filtro.etiqueta}>
                {filtro.multiple ? (
                  // Feature #1088: el mismo desplegable con casillas que en escritorio, en su media fila.
                  <SelectorMultiple
                    etiqueta={filtro.etiqueta}
                    opciones={filtro.opciones}
                    valor={(borrador[filtro.id] ?? valorSinFiltrar(filtro)).split(',')}
                    onCambiar={(marcados) => setBorrador({ ...borrador, [filtro.id]: marcados.join(',') })}
                    claseCampo={CLASE_SELECT_FILTRO_BLOQUE}
                  />
                ) : (
                  <select
                    aria-label={filtro.etiqueta}
                    value={borrador[filtro.id] ?? TODOS}
                    onChange={(e) => setBorrador({ ...borrador, [filtro.id]: e.target.value })}
                    className={CLASE_SELECT_FILTRO_BLOQUE}
                  >
                    {filtro.opciones.map((opcion) => (
                      <option key={opcion.value} value={opcion.value}>
                        {opcion.label}
                      </option>
                    ))}
                  </select>
                )}
              </CampoFilterBar>
            ))}
          </div>
        </PanelFiltrosMovil>
      )}
    </div>
  )
}
