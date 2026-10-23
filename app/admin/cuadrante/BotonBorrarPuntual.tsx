'use client'

import { useBorrarEntrenamientoPuntual } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/useBorrarEntrenamientoPuntual'

export default function BotonBorrarPuntual({
  sesionId, balonesPerdidos, incidenciasAbiertas,
}: {
  sesionId: string
  balonesPerdidos: number
  incidenciasAbiertas: number
}) {
  const { borrar, procesando, error, modalConfirmacion } = useBorrarEntrenamientoPuntual(sesionId, balonesPerdidos, incidenciasAbiertas)

  return (
    <div className="flex flex-col items-end shrink-0">
      <button onClick={borrar} disabled={procesando} className="text-xs text-danger hover:underline disabled:opacity-50">
        Borrar
      </button>
      {error && <p className="text-[10px] text-danger mt-0.5 max-w-[10rem] text-right">{error}</p>}
      {modalConfirmacion}
    </div>
  )
}
