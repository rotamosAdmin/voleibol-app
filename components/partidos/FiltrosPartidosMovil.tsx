'use client'

import { useMemo, useState } from 'react'
import { CalendarDays, RotateCcw } from 'lucide-react'
import PanelFiltrosMovil, { BarraFiltrosMovil } from '@/components/ui/PanelFiltrosMovil'
import WeekSelector from '@/components/ui/WeekSelector'
import { CampoFilterBar, CLASE_SELECT_FILTRO_BLOQUE } from '@/components/ui/FilterBar'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { jornadasVecinas } from '@/lib/partidos/jornadaPartidos'
import { INTERVALO_POR_DEFECTO, resolverIntervaloPartidos, textoIntervaloPartidos, type IntervaloPartidos } from '@/lib/partidos/intervaloPartidos'

const TODOS = 'todos'

type FiltroMovil = { id: string; etiqueta: string; opciones: readonly { value: string; label: string }[] }

/** Lo que se aplica al pulsar "Aplicar": intervalo, su inicio (YYYY-MM-DD, `null` en Temporada y Jornada) y los filtros. */
export type FiltrosPartidosAplicados = { intervalo: IntervaloPartidos; inicio: string | null; valores: Record<string, string> }

type FiltrosPartidosMovilProps = {
  opcionesIntervalo: readonly { id: IntervaloPartidos; etiqueta: string }[]
  intervalo: IntervaloPartidos
  /** Inicio (YYYY-MM-DD) de la semana o el mes mostrados; `null` en Temporada y Jornada. */
  inicio: string | null
  /**
   * Feature #807: con el periodo Jornada ya cargado, la jornada por defecto
   * (`actual`) y la que se ve (`vista`), para `‹ Jornada N ›`. `null` en los
   * demás periodos: si en el panel se elige Jornada, se ve «Jornada actual»
   * (o la del filtro) sin flechas hasta aplicar, porque aún no están
   * cargados los partidos de toda la temporada.
   */
  jornada: { lista: string[]; actual: string | null } | null
  temporadaNombre: string | null
  /** Los mismos filtros que la `FilterBar` de escritorio, con Jornada (se oculta aquí con el periodo Jornada); vacío sin temporada activa. */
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
 * Barra y panel son `BarraFiltrosMovil`/`PanelFiltrosMovil` (feature #743,
 * compartidos con la pestaña Clasificación).
 */
export default function FiltrosPartidosMovil({
  opcionesIntervalo,
  intervalo,
  inicio,
  jornada,
  temporadaNombre,
  filtros,
  valores,
  resultados,
  onAplicar,
}: FiltrosPartidosMovilProps) {
  const [borrador, setBorrador] = useState<FiltrosPartidosAplicados | null>(null)
  // Con Jornada, la jornada vista no es un filtro (feature #807).
  const visibles = (enIntervalo: IntervaloPartidos) => filtros.filter((f) => !(f.id === 'jornada' && enIntervalo === 'jornada'))
  const activos = visibles(intervalo).filter((f) => (valores[f.id] ?? TODOS) !== TODOS).length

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
    // ("hoy") y no debe contar como cambio si ya se ve el mes actual.
    if (borrador && intervaloBorrador) {
      onAplicar({ ...borrador, inicio: 'inicio' in intervaloBorrador ? intervaloBorrador.inicio : null })
    }
    setBorrador(null)
  }

  // Vecinas de la jornada del borrador: solo con Jornada ya cargada (ver `jornada`).
  const jornadaBorrador = useMemo(() => {
    if (!borrador || !jornada || borrador.intervalo !== 'jornada') return null
    const elegida = borrador.valores.jornada ?? TODOS
    return jornadasVecinas(jornada.lista, elegida === TODOS ? jornada.actual : elegida)
  }, [borrador, jornada])

  function textoJornada(elegida: string): string {
    if (elegida !== TODOS) return `Jornada ${elegida}`
    if (jornada) return jornada.actual ? `Jornada ${jornada.actual}` : 'Sin jornadas'
    return 'Jornada actual'
  }

  function cambiarJornada(nueva: string) {
    if (borrador) setBorrador({ ...borrador, valores: { ...borrador.valores, jornada: nueva } })
  }

  function limpiar() {
    setBorrador({ intervalo: INTERVALO_POR_DEFECTO, inicio: null, valores: Object.fromEntries(filtros.map((f) => [f.id, TODOS])) })
  }

  return (
    <div className="flex flex-col gap-3">
      <BarraFiltrosMovil texto={`Filtros (${activos})`} onAbrir={abrir} />

      {resultados !== undefined && <p className="font-body text-sm text-text-secondary">{resultados} resultados</p>}

      {borrador && intervaloBorrador && (
        <PanelFiltrosMovil
          titulo="Filtros"
          onCerrar={cerrar}
          onAplicar={aplicar}
          accionSecundaria={
            <button type="button" onClick={limpiar} className="flex h-11 items-center gap-2 font-body text-[15px] font-medium text-club hover:underline">
              <RotateCcw size={20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              Limpiar filtros
            </button>
          }
        >
          {/* Columna derecha más ancha, como en el mockup: el rango de la semana cabe sin truncar desde 360 px. */}
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-3">
            <CampoFilterBar etiqueta="Periodo">
              <select
                aria-label="Periodo"
                value={borrador.intervalo}
                // Como en escritorio: cambiar de periodo vuelve al de hoy y,
                // al salir de Jornada, el filtro Jornada vuelve a «Todas».
                onChange={(e) => {
                  const nuevo = e.target.value as IntervaloPartidos
                  const valoresNuevos = borrador.intervalo === 'jornada' && nuevo !== 'jornada' ? { ...borrador.valores, jornada: TODOS } : borrador.valores
                  setBorrador({ ...borrador, intervalo: nuevo, inicio: null, valores: valoresNuevos })
                }}
                className={CLASE_SELECT_FILTRO_BLOQUE}
              >
                {opcionesIntervalo.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.etiqueta}
                  </option>
                ))}
              </select>
            </CampoFilterBar>

            {intervaloBorrador.intervalo === 'jornada' ? (
              temporadaNombre ? (
                <CampoFilterBar etiqueta="Jornada">
                  <WeekSelector
                    rangoTexto={textoJornada(borrador.valores.jornada ?? TODOS)}
                    onAnterior={() => jornadaBorrador?.anterior && cambiarJornada(jornadaBorrador.anterior)}
                    onSiguiente={() => jornadaBorrador?.siguiente && cambiarJornada(jornadaBorrador.siguiente)}
                    sinAnterior={!jornadaBorrador?.anterior}
                    sinSiguiente={!jornadaBorrador?.siguiente}
                    unidad="Jornada"
                    variante="campo"
                    fluido
                  />
                </CampoFilterBar>
              ) : (
                <div />
              )
            ) : 'inicio' in intervaloBorrador ? (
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
            {('inicio' in intervaloBorrador || temporadaNombre) &&
              visibles(intervaloBorrador.intervalo).map((filtro) => (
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
        </PanelFiltrosMovil>
      )}
    </div>
  )
}
