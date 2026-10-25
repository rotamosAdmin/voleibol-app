'use client'

import { ArrowLeftRight, Minus, Plus } from 'lucide-react'
import type { EquipoLiga, OrigenCambioPuntos, SetLiga } from '@/lib/ligas/resultadoPartidoLiga'
import EscudoPartidoLiga from './EscudoPartidoLiga'

const MAXIMO_PUNTOS = 99

const CLASE_BOTON = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-50'

type Equipo = { nombre: string; escudoUrl: string | null }

/**
 * Marcador del set en curso (feature #876, mockup
 * `docs/mockups/league/Referee_Match_Detail_Mobile.png`). Una columna por
 * equipo, con todo en el mismo eje: escudo, nombre, sets ganados y, debajo,
 * los puntos del set elegido con − y + a los lados y editables a mano en el
 * centro. En medio, el set elegido; debajo, el selector de set (1-5).
 * No guarda nada por sí mismo: avisa del nuevo marcador con `onCambiar` y de
 * si fue un toque del + o el − (`paso`) o puntos escritos (`manual`), que es
 * lo que el acta usa para contar cómo se fueron sumando.
 * Con `invertido` (⇄, feature #1019) el visitante va a la izquierda: solo
 * cambia dónde se ve cada equipo; los sets siguen siendo desde el local.
 * Debajo de los puntos, los tiempos muertos de cada equipo en el set elegido
 * (feature #1019): «T. muerto n/máx.» los pide y − quita el último; sin
 * tiempos muertos en la edición (máximo 0), la fila no sale.
 */
export default function MarcadorSetEnCurso({
  local,
  visitante,
  sets,
  indice,
  totalSets,
  ganados,
  deshabilitado,
  invertido,
  tiemposMuertos,
  maximoTiemposMuertos,
  onIndice,
  onCambiar,
  onInvertir,
  onTiempoMuerto,
}: {
  local: Equipo
  visitante: Equipo
  /** Sets anotados hasta ahora; el último es el que está en juego. */
  sets: readonly SetLiga[]
  /** Set elegido (0 = primero). */
  indice: number
  /** Sets que tiene el partido (3 o 5). */
  totalSets: number
  /** Sets ganados por cada lado (los terminados). */
  ganados: { setsLocal: number; setsVisitante: number }
  deshabilitado: boolean
  /** El visitante se ve a la izquierda (cambio de lado). */
  invertido: boolean
  /** Tiempos muertos que ha pedido cada equipo en el set elegido. */
  tiemposMuertos: Record<EquipoLiga, number>
  /** Máximo por equipo y set (regla de la edición). */
  maximoTiemposMuertos: number
  onIndice: (indice: number) => void
  onCambiar: (sets: SetLiga[], origen: OrigenCambioPuntos) => void
  onInvertir: () => void
  onTiempoMuerto: (equipo: EquipoLiga, accion: 'marcar' | 'quitar') => void
}) {
  const actual = sets[indice] ?? { local: 0, visitante: 0 }

  function poner(lado: 'local' | 'visitante', puntos: number, origen: OrigenCambioPuntos) {
    const valor = Math.max(0, Math.min(MAXIMO_PUNTOS, puntos))
    if (valor === actual[lado]) return
    onCambiar(
      sets.map((s, i) => (i === indice ? { ...s, [lado]: valor } : s)),
      origen
    )
  }

  const textoSets = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`

  const columna = (lado: 'local' | 'visitante', equipo: Equipo, columnaGrid: string) => (
    <>
      <div className={`${columnaGrid} row-start-1 flex justify-center`}>
        <EscudoPartidoLiga url={equipo.escudoUrl} nombre={equipo.nombre} tamano="detalle" />
      </div>
      <p className={`${columnaGrid} row-start-2 min-w-0 truncate text-center font-display text-base font-bold uppercase text-ink`}>{equipo.nombre}</p>
      <p className={`${columnaGrid} row-start-3 text-center font-body text-sm text-text-secondary`}>
        {textoSets(lado === 'local' ? ganados.setsLocal : ganados.setsVisitante)}
      </p>
      <div className={`${columnaGrid} row-start-4 flex items-center justify-center gap-1 sm:gap-1.5`}>
        <button
          type="button"
          aria-label={`Quitar un punto a ${equipo.nombre}`}
          disabled={deshabilitado || actual[lado] === 0}
          onClick={() => poner(lado, actual[lado] - 1, 'paso')}
          className={`${CLASE_BOTON} border-line bg-marfil text-ink hover:bg-line/40`}
        >
          <Minus size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <input
          inputMode="numeric"
          aria-label={`Puntos de ${equipo.nombre}`}
          disabled={deshabilitado}
          value={actual[lado]}
          onChange={(e) => poner(lado, Number(e.target.value.replace(/\D/g, '').slice(0, 2) || 0), 'manual')}
          onFocus={(e) => e.target.select()}
          className="h-11 w-10 rounded-lg border border-line bg-surface px-1 text-center sm:w-12 font-display text-2xl font-bold text-ink focus:border-club foco-campo disabled:bg-marfil"
        />
        <button
          type="button"
          aria-label={`Sumar un punto a ${equipo.nombre}`}
          disabled={deshabilitado}
          onClick={() => poner(lado, actual[lado] + 1, 'paso')}
          className={`${CLASE_BOTON} border-club bg-club text-white hover:bg-club/90`}
        >
          <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {maximoTiemposMuertos > 0 && (
        <div className={`${columnaGrid} row-start-5 flex items-center justify-center gap-1 sm:gap-1.5`}>
          <button
            type="button"
            aria-label={`Quitar un tiempo muerto a ${equipo.nombre}`}
            disabled={deshabilitado || tiemposMuertos[lado] === 0}
            onClick={() => onTiempoMuerto(lado, 'quitar')}
            className={`${CLASE_BOTON} border-line bg-marfil text-ink hover:bg-line/40`}
          >
            <Minus size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`T. muerto ${tiemposMuertos[lado]}/${maximoTiemposMuertos} · ${equipo.nombre}`}
            disabled={deshabilitado || tiemposMuertos[lado] >= maximoTiemposMuertos}
            onClick={() => onTiempoMuerto(lado, 'marcar')}
            className="h-11 w-[5.5rem] shrink-0 sm:w-[6.125rem] whitespace-nowrap rounded-lg border border-line bg-surface px-1 font-body text-xs font-semibold text-ink transition-colors hover:bg-marfil disabled:cursor-not-allowed disabled:opacity-50"
          >
            T. muerto {tiemposMuertos[lado]}/{maximoTiemposMuertos}
          </button>
        </div>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-0.5 gap-y-1.5 sm:gap-x-3">
        {invertido ? columna('visitante', visitante, 'col-start-1') : columna('local', local, 'col-start-1')}
        <button
          type="button"
          aria-label="Cambiar los equipos de lado"
          aria-pressed={invertido}
          title="Cambiar los equipos de lado"
          onClick={onInvertir}
          className={`${CLASE_BOTON} col-start-2 row-start-1 justify-self-center border-line bg-surface text-club hover:bg-marfil`}
        >
          <ArrowLeftRight size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <div className="col-start-2 row-start-4 flex flex-col items-center rounded-lg border border-line bg-marfil px-2 py-1 font-body">
          <span className="text-xs text-text-secondary">Set</span>
          <span className="font-display text-lg font-bold leading-none text-ink">{indice + 1}</span>
        </div>
        {invertido ? columna('local', local, 'col-start-3') : columna('visitante', visitante, 'col-start-3')}
      </div>

      <div role="group" aria-label="Set" className="flex justify-between gap-2">
        {Array.from({ length: totalSets }, (_, i) => {
          const existe = i < sets.length
          const elegido = i === indice
          return (
            <button
              key={i}
              type="button"
              disabled={!existe}
              aria-pressed={elegido}
              aria-label={`Set ${i + 1}`}
              onClick={() => onIndice(i)}
              className={`h-11 min-w-0 flex-1 rounded-lg border font-body text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                elegido ? 'border-club bg-club text-white' : 'border-line bg-surface text-ink hover:bg-marfil'
              }`}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
    </div>
  )
}
