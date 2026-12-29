'use client'

import { useState } from 'react'
import { History } from 'lucide-react'
import ModalCronologiaPartido from './ModalCronologiaPartido'
import { useCargarCronologia } from './ProveedorMarcador'

/**
 * «Ver cronología» (feature #1110) en el detalle de un partido anotado en el
 * marcador en directo. Mismo aspecto que `EnlaceResultadosJornada` en su
 * variante `detalle`. No se pinta sin `ProveedorMarcador` por encima; que haya
 * algo que ver (`conCronologia`) lo comprueba quien lo monta.
 */
export default function EnlaceCronologia({ partidoId }: { partidoId: string }) {
  const [abierto, setAbierto] = useState(false)
  const cargar = useCargarCronologia()
  if (!cargar) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 font-body text-sm font-medium text-club hover:underline"
      >
        <History size={16} strokeWidth={1.75} aria-hidden="true" />
        Ver cronología
      </button>
      {abierto && <ModalCronologiaPartido partidoId={partidoId} cargar={cargar} onCerrar={() => setAbierto(false)} />}
    </>
  )
}
