'use client'

import { useState } from 'react'
import { BarChart3, Dices } from 'lucide-react'
import { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import EmptyState from '@/components/ui/EmptyState'
import { aFilaClasificacion, empatesPendientes, significadosColumnasLiga } from '@/lib/ligas/clasificacion'
import type { ClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import ModalSorteoLiga from './ModalSorteoLiga'

/**
 * Pestaña Clasificación de una edición (feature #832): la clasificación
 * provisional (partidos finalizados; los anulados no cuentan) con la tabla
 * expandida compartida con Deportista y la web pública. Los empates que
 * ningún criterio resuelve comparten posición y llevan un aviso; el
 * organizador los resuelve a mano en `ModalSorteoLiga`. En una temporada
 * cerrada es de solo consulta.
 */
export default function ClasificacionLiga({
  edicionId,
  clasificacion,
  soloConsulta,
  onGuardado,
}: {
  edicionId: string
  clasificacion: ClasificacionEdicion
  soloConsulta: boolean
  onGuardado: (mensaje: string) => void
}) {
  const [sorteo, setSorteo] = useState<number | null>(null)

  if (clasificacion.partidosJugados === 0) {
    return (
      <EmptyState
        icono={<BarChart3 size={48} strokeWidth={1.75} className="text-club" />}
        titulo="Sin clasificación"
        descripcion="La clasificación aparece cuando se finaliza el primer partido de la liga."
      />
    )
  }

  const empates = empatesPendientes(clasificacion.filas)
  const abierto = sorteo === null ? null : empates.find((grupo) => grupo[0].posicion === sorteo)

  return (
    <section aria-label="Clasificación" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <header className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Clasificación</h2>
        <p className="font-body text-sm text-text-secondary">
          Provisional · {clasificacion.partidosJugados} {clasificacion.partidosJugados === 1 ? 'partido finalizado' : 'partidos finalizados'}
        </p>
      </header>

      <TablaClasificacionCompacta
        filas={clasificacion.filas.map((f) => aFilaClasificacion(f, f.nombre))}
        equipoPropioId=""
        expandida
        significados={significadosColumnasLiga(clasificacion.setsPartido)}
      />

      {empates.length > 0 && (
        <ul className="flex flex-col gap-2">
          {empates.map((grupo) => (
            <li key={grupo[0].posicion} className="flex items-start gap-2 font-body text-sm text-ink">
              <Dices size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                Empate sin resolver en la posición {grupo[0].posicion}: {grupo.map((f) => f.nombre).join(', ')}.
                {!soloConsulta && (
                  <>
                    {' '}
                    <button type="button" onClick={() => setSorteo(grupo[0].posicion)} className="font-medium text-club hover:underline">
                      Fijar sorteo
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {abierto && (
        <ModalSorteoLiga
          edicionId={edicionId}
          posicion={abierto[0].posicion}
          empatados={abierto.map((f) => ({ participanteId: f.participanteId, nombre: f.nombre }))}
          onGuardado={(mensaje) => {
            setSorteo(null)
            onGuardado(mensaje)
          }}
          onCerrar={() => setSorteo(null)}
        />
      )}
    </section>
  )
}
