'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

type Incidencia = {
  id: string
  tipo: string
  descripcion: string | null
  fotoUrl: string | null
  fotoError: string | null
  estado: string
  fechaHora: string
  resueltaEn: string | null
  resueltaPorNombre: string | null
  reportadoPor: string
  contexto: string
}

export default function FilaIncidencia({ incidencia }: { incidencia: Incidencia }) {
  const [estado, setEstado] = useState(incidencia.estado)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fotoAmpliada, setFotoAmpliada] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function alternarEstado() {
    setProcesando(true)
    setError(null)

    const nuevoEstado = estado === 'abierta' ? 'resuelta' : 'abierta'
    const { error } = await supabase.from('incidencias').update({ estado: nuevoEstado }).eq('id', incidencia.id)

    setProcesando(false)

    if (error) {
      setError('No se ha podido actualizar: ' + error.message)
      return
    }

    setEstado(nuevoEstado)
    router.refresh()
  }

  const fecha = new Date(incidencia.fechaHora).toLocaleString('es-ES', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  const fechaResuelta = incidencia.resueltaEn
    ? new Date(incidencia.resueltaEn).toLocaleString('es-ES', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      })
    : null

  const cierre = incidencia.resueltaPorNombre ? `${incidencia.resueltaPorNombre} (admin)` : 'automático'

  return (
    <div className="p-4 flex gap-4">
      {incidencia.fotoUrl && (
        <button
          type="button"
          onClick={() => setFotoAmpliada(true)}
          className="shrink-0"
          aria-label="Ver foto en grande"
          style={{ width: 64, height: 64, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <img
            src={incidencia.fotoUrl}
            alt="Foto de la incidencia"
            style={{
              width: 64,
              height: 64,
              objectFit: 'cover',
              borderRadius: 6,
              border: '1px solid #e5e7eb',
              display: 'block',
            }}
          />
        </button>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="text-xs font-medium bg-gray-100 text-gray-700 rounded-md px-2 py-0.5">{incidencia.tipo}</span>
          <span className={`text-xs rounded-md px-2 py-0.5 ${estado === 'abierta' ? 'bg-red-50 text-[var(--rojo)]' : 'bg-green-50 text-[var(--verde-oscuro)]'}`}>
            {estado === 'abierta' ? 'Abierta' : 'Resuelta'}
          </span>
        </div>

        <p className="text-sm font-medium">{incidencia.contexto}</p>
        {incidencia.descripcion && <p className="text-sm text-gray-600 mt-0.5">{incidencia.descripcion}</p>}

        {incidencia.fotoError && (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-md px-2 py-1 mt-1.5 inline-block">
            Quiso adjuntar una foto pero no llegó: {incidencia.fotoError}
          </p>
        )}

        <p className="text-xs text-gray-400 mt-1.5">Abierta: {fecha} · Reportado por {incidencia.reportadoPor}</p>
        {estado === 'resuelta' && fechaResuelta && (
          <p className="text-xs text-gray-400 mt-0.5">Resuelta: {fechaResuelta} · {cierre}</p>
        )}

        {error && <p className="text-xs text-[var(--rojo)] mt-1">{error}</p>}
      </div>

      <button
        onClick={alternarEstado}
        disabled={procesando}
        className="text-xs shrink-0 self-start border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-50"
      >
        {estado === 'abierta' ? 'Marcar resuelta' : 'Reabrir'}
      </button>

      {fotoAmpliada && incidencia.fotoUrl && (
        <div
          className="fixed inset-0 flex items-center justify-center p-6 z-50"
          style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}
          onClick={() => setFotoAmpliada(false)}
        >
          <div
            className="relative"
            style={{ maxWidth: '90vw', maxHeight: '85vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={incidencia.fotoUrl}
              alt="Foto de la incidencia ampliada"
              style={{ maxWidth: '90vw', maxHeight: '85vh', borderRadius: 8, objectFit: 'contain', display: 'block' }}
            />
            <button
              onClick={() => setFotoAmpliada(false)}
              className="absolute"
              style={{
                top: -12, right: -12, width: 32, height: 32, borderRadius: '50%',
                background: 'white', color: '#111827', boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, border: 'none', cursor: 'pointer',
              }}
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
