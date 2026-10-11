'use client'

import { useState } from 'react'
import { CalendarDays, ChevronDown, Funnel, RotateCcw, X } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import WeekSelector from '@/components/ui/WeekSelector'
import { CampoFilterBar, CLASE_SELECT_FILTRO_BLOQUE } from '@/components/ui/FilterBar'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos, textoIntervaloPartidos, type IntervaloPartidos } from '@/lib/partidos/intervaloPartidos'

const TODOS = 'todos'

type FiltroMovil = { id: string; etiqueta: string; opciones: readonly { value: string; label: string }[] }

/** Lo que se aplica al pulsar "Aplicar": intervalo, su inicio (YYYY-MM-DD, `null` en Temporada) y los filtros. */
export type FiltrosPartidosAplicados = { intervalo: IntervaloPartidos; inicio: string | null; valores: Record<string, string> }

type FiltrosPartidosMovilProps = {
  opcionesIntervalo: readonly { id: IntervaloPartidos; etiqueta: string }[]
  intervalo: IntervaloPartidos
  /** Inicio (YYYY-MM-DD) de la semana o el mes mostrados; `null` en Temporada. */
  inicio: string | null
  temporadaNombre: string | null
  /** Los mismos filtros que la `FilterBar` de escritorio (vacío sin temporada activa). */
  filtros: readonly FiltroMovil[]
  valores: Record<string, string>
  resultados?: number
  onAplicar: (aplicados: FiltrosPartidosAplicados) => void
}

/**
 * Filtros del módulo Partidos en móvil (feature #741, mockups
 * `public/Mocks/matches/FiltroPartidos_Collapsed_Mobile.png` y
 * `FiltroPartidos_Expanded_Mobile.png`): barra plegada "Filtros (n)" que
 * abre los mismos controles que la `FilterBar` de escritorio en un `Modal`
 * anclado arriba. Lo que se cambia en el panel es provisional hasta
 * "Aplicar"; cerrarlo lo descarta. La semana o el mes provisionales se
 * calculan aquí con `resolverIntervaloPartidos`, igual que la web pública.
 */
export default function FiltrosPartidosMovil({
  opcionesIntervalo,
  intervalo,
  inicio,
  temporadaNombre,
  filtros,
  valores,
  resultados,
  onAplicar,
}: FiltrosPartidosMovilProps) {
  const [borrador, setBorrador] = useState<FiltrosPartidosAplicados | null>(null)
  const activos = filtros.filter((f) => (valores[f.id] ?? TODOS) !== TODOS).length

  function abrir() {
    setBorrador({ intervalo, inicio, valores: { ...valores } })
  }

  function cerrar() {
    setBorrador(null)
  }

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const intervaloBorrador = borrador ? resolverIntervaloPartidos(borrador.intervalo, borrador.inicio ?? undefined, hoy) : null

  function aplicar() {
    // Inicio ya resuelto (lunes o día 1): "Limpiar filtros" deja `null`
    // ("hoy") y no debe contar como cambio si ya se ve la semana actual.
    if (borrador && intervaloBorrador) {
      onAplicar({ ...borrador, inicio: intervaloBorrador.intervalo === 'temporada' ? null : intervaloBorrador.inicio })
    }
    setBorrador(null)
  }

  function limpiar() {
    setBorrador({ intervalo: 'semana', inicio: null, valores: Object.fromEntries(filtros.map((f) => [f.id, TODOS])) })
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={abrir}
        aria-haspopup="dialog"
        className="flex h-12 w-full items-center gap-3 rounded-lg bg-club/5 px-4 font-body text-[15px] font-medium text-club"
      >
        <Funnel size={20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
        Filtros ({activos})
        <ChevronDown size={20} strokeWidth={1.75} className="ml-auto shrink-0 text-ink" aria-hidden="true" />
      </button>

      {resultados !== undefined && <p className="font-body text-sm text-text-secondary">{resultados} resultados</p>}

      {borrador && intervaloBorrador && (
        <Modal
          titulo="Filtros"
          onCerrar={cerrar}
          posicion="superior"
          cabecera={
            <div className="mb-4 flex items-center gap-3">
              <Funnel size={24} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
              <h2 className="font-body text-lg font-bold text-ink">Filtros</h2>
              <button
                type="button"
                onClick={cerrar}
                aria-label="Cerrar"
                className="-mr-2 ml-auto flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-marfil"
              >
                <X size={24} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          }
        >
          {/* Columna derecha más ancha, como en el mockup: el rango de la semana cabe sin truncar desde 360 px. */}
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-3">
            <CampoFilterBar etiqueta="Periodo">
              <select
                aria-label="Periodo"
                value={borrador.intervalo}
                // Como en escritorio: cambiar de periodo vuelve al de hoy.
                onChange={(e) => setBorrador({ ...borrador, intervalo: e.target.value as IntervaloPartidos, inicio: null })}
                className={CLASE_SELECT_FILTRO_BLOQUE}
              >
                {opcionesIntervalo.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.etiqueta}
                  </option>
                ))}
              </select>
            </CampoFilterBar>

            {intervaloBorrador.intervalo !== 'temporada' ? (
              <CampoFilterBar etiqueta={intervaloBorrador.intervalo === 'mes' ? 'Mes' : 'Semana'}>
                <WeekSelector
                  rangoTexto={textoIntervaloPartidos(intervaloBorrador, true)}
                  onAnterior={() => setBorrador({ ...borrador, inicio: intervaloBorrador.inicioAnterior })}
                  onSiguiente={() => setBorrador({ ...borrador, inicio: intervaloBorrador.inicioSiguiente })}
                  unidad={intervaloBorrador.intervalo === 'mes' ? 'Mes' : 'Semana'}
                  variante="campo"
                  fluido
                />
              </CampoFilterBar>
            ) : temporadaNombre ? (
              <CampoFilterBar etiqueta="Temporada">
                <span className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink">
                  <CalendarDays size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                  <span className="truncate">Temporada {temporadaNombre}</span>
                </span>
              </CampoFilterBar>
            ) : (
              <div />
            )}

            {/* Con Temporada sin temporada activa no hay filtros: solo Periodo. */}
            {(intervaloBorrador.intervalo !== 'temporada' || temporadaNombre) &&
              filtros.map((filtro) => (
                <CampoFilterBar key={filtro.id} etiqueta={filtro.etiqueta}>
                  <select
                    aria-label={filtro.etiqueta}
                    value={borrador.valores[filtro.id] ?? TODOS}
                    onChange={(e) => setBorrador({ ...borrador, valores: { ...borrador.valores, [filtro.id]: e.target.value } })}
                    className={CLASE_SELECT_FILTRO_BLOQUE}
                  >
                    {filtro.opciones.map((opcion) => (
                      <option key={opcion.value} value={opcion.value}>
                        {opcion.label}
                      </option>
                    ))}
                  </select>
                </CampoFilterBar>
              ))}
          </div>

          <div className="mt-5 flex items-center justify-between gap-4">
            <button type="button" onClick={limpiar} className="flex h-11 items-center gap-2 font-body text-[15px] font-medium text-club hover:underline">
              <RotateCcw size={20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              Limpiar filtros
            </button>
            <PrimaryButton type="button" onClick={aplicar} className="flex min-w-[9rem] items-center justify-center gap-2">
              <Funnel size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              Aplicar
            </PrimaryButton>
          </div>
        </Modal>
      )}
    </div>
  )
}
