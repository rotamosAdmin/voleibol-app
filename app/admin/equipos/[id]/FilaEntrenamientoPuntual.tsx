'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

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
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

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

    const { data: incidenciasResueltas, error } = await supabase.rpc('borrar_entrenamiento_puntual', {
      p_sesion_id: sesionId,
    })

    setProcesando(false)

    if (error) {
      setError('No se ha podido borrar: ' + error.message)
      return
    }

    // Si alguna otra sesión de la misma cancha tenía un aviso de conflicto
    // precisamente contra esta, la RPC ya lo ha resuelto — avisa por email
    // de que ya no hay conflicto, igual que al cancelar o borrar un horario.
    for (const fila of incidenciasResueltas ?? []) {
      fetch('/api/notificar-conflicto-resuelto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: fila.incidencia_id }),
      }).catch(() => {})
    }

    router.refresh()
  }

  return (
    <div className="p-4 flex justify-between items-center text-sm gap-3">
      <div>
        <span className="block">{fechaHoraTexto}</span>
        {duracionMin && (
          <span className="text-[10px] text-gray-400 bg-gray-100 rounded px-1.5 py-0.5 inline-block mt-1">
            {duracionMin} min
          </span>
        )}
      </div>
      <span className="text-gray-500">{nombreUbicacion}</span>
      <span className="text-gray-700">{nombreEntrenador}</span>
      <span className={`text-xs rounded-md px-2 py-0.5 ${etiquetaClase}`}>{etiquetaTexto}</span>
      <div className="flex flex-col items-end shrink-0">
        <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">
          Borrar
        </button>
        {error && <p className="text-xs text-[var(--rojo)] mt-1">{error}</p>}
      </div>
    </div>
  )
}
