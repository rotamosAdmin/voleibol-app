'use client'

import { useBorrarEntrenamientoPuntual } from './useBorrarEntrenamientoPuntual'

export default function FilaEntrenamientoPuntual({
  sesionId, fechaHoraTexto, duracionMin, nombreUbicacion, nombreEntrenador, etiquetaTexto, etiquetaClase,
  balonesPerdidos, incidenciasAbiertas,
}: {
  sesionId: string
  fechaHoraTexto: string
  duracionMin: number | null
  nombreUbicacion: string
  nombreEntrenador: string
  etiquetaTexto: string
  etiquetaClase: string
  balonesPerdidos: number
  incidenciasAbiertas: number
}) {
  const { borrar, procesando, error, modalConfirmacion } = useBorrarEntrenamientoPuntual(sesionId, balonesPerdidos, incidenciasAbiertas)

  return (
    <div className="p-4 flex justify-between items-center text-sm gap-3">
      <div>
        <span className="block">{fechaHoraTexto}</span>
        {duracionMin && (
          <span className="text-[10px] text-text-secondary bg-line/40 rounded px-1.5 py-0.5 inline-block mt-1">
            {duracionMin} min
          </span>
        )}
      </div>
      <span className="text-text-secondary">{nombreUbicacion}</span>
      <span className="text-ink">{nombreEntrenador}</span>
      <span className={`text-xs rounded-md px-2 py-0.5 ${etiquetaClase}`}>{etiquetaTexto}</span>
      <div className="flex flex-col items-end shrink-0">
        <button onClick={borrar} disabled={procesando} className="text-xs text-danger hover:underline disabled:opacity-50">
          Borrar
        </button>
        {error && <p className="text-xs text-danger mt-1">{error}</p>}
      </div>
      {modalConfirmacion}
    </div>
  )
}
