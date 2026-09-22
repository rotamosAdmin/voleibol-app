'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { borrarEntrenamientoPuntual } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'

export default function BotonBorrarPuntual({
  sesionId, balonesPerdidos, incidenciasAbiertas,
}: {
  sesionId: string
  balonesPerdidos: number
  incidenciasAbiertas: number
}) {
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()

  async function borrar() {
    let mensaje = '¿Borrar este entrenamiento puntual?'
    if (balonesPerdidos > 0 || incidenciasAbiertas > 0) {
      const partes: string[] = []
      if (balonesPerdidos > 0) partes.push(`${balonesPerdidos} balón(es) perdido(s) registrado(s)`)
      if (incidenciasAbiertas > 0) partes.push(`${incidenciasAbiertas} incidencia(s) abierta(s)`)
      mensaje = `Este entrenamiento tiene ${partes.join(' y ')}. Al borrarlo se perderá también ese historial. ¿Borrar de todas formas?`
    }
    if (!confirm(mensaje)) return

    setProcesando(true)
    setError(null)

    const resultado = await borrarEntrenamientoPuntual(sesionId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  return (
    <div className="flex flex-col items-end shrink-0">
      <button onClick={borrar} disabled={procesando} className="text-xs text-danger hover:underline disabled:opacity-50">
        Borrar
      </button>
      {error && <p className="text-[10px] text-danger mt-0.5 max-w-[10rem] text-right">{error}</p>}
    </div>
  )
}
