'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import type { ResultadoRival } from '@/lib/partidos/resultadosCompeticion'

type ResultadosRivalProps = {
  resultados: ResultadoRival[]
  proveedorCode: string | null
}

/** «J05»: la jornada con dos cifras si es un número; tal cual si el organizador la nombra de otra forma. */
function etiquetaJornada(jornada: string | null): string {
  if (!jornada?.trim()) return '—'
  return /^\d+$/.test(jornada.trim()) ? `J${jornada.trim().padStart(2, '0')}` : jornada.trim()
}

/**
 * Feature #868: «Detalle de resultados del rival», los partidos del rival en la competición, jornada a jornada,
 * dentro del análisis del rival (`AnalisisRivalModal`). Plegado por defecto:
 * al final de la temporada son 22 partidos. Una línea por partido con el
 * escudo del contrario, «Vence 3-0 a X» / «Pierde 2-3 ante Z» y los parciales
 * de cada set debajo. Mismo criterio de color que «Enfrentamientos previos»:
 * verde si ganó, rojo si perdió. Sin partidos, no se pinta.
 */
export default function ResultadosRival({ resultados, proveedorCode }: ResultadosRivalProps) {
  const [abierto, setAbierto] = useState(false)
  if (resultados.length === 0) return null

  return (
    <>
      <hr className="my-4 border-line" />
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="flex min-h-11 w-full items-center justify-between font-body text-sm font-bold text-ink"
      >
        Detalle de resultados del rival ({resultados.length})
        {abierto ? (
          <ChevronUp size={18} strokeWidth={1.75} className="text-text-secondary" aria-hidden="true" />
        ) : (
          <ChevronDown size={18} strokeWidth={1.75} className="text-text-secondary" aria-hidden="true" />
        )}
      </button>

      {abierto && (
        <ul className="mt-1 flex flex-col">
          {resultados.map((r) => {
            const gano = r.setsRival > r.setsContrario
            const parciales = r.detalleSets?.length ? r.detalleSets.map((s) => `${s.favor}-${s.contra}`).join(' / ') : null
            return (
              <li key={r.partidoId} className="flex items-start gap-3 border-b border-line py-2 last:border-b-0">
                <span className="w-9 shrink-0 pt-0.5 font-body text-xs font-semibold text-text-secondary">{etiquetaJornada(r.jornada)}</span>
                <EscudoEquipo clubIdExterno={r.contrario.clubIdExterno} proveedorCode={proveedorCode} />
                <div className="min-w-0 flex-1">
                  <p className="font-body text-sm text-ink">
                    <span className={`font-semibold ${gano ? 'text-club' : 'text-danger'}`}>
                      {gano ? 'Vence' : 'Pierde'} {r.setsRival}-{r.setsContrario}
                    </span>{' '}
                    {gano ? 'a' : 'ante'} {r.contrario.nombre}
                  </p>
                  {parciales && <p className="font-body text-xs text-text-secondary">{parciales}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
