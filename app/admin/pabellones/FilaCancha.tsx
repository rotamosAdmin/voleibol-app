'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'

type Cancha = {
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
}

export default function FilaCancha({ cancha }: { cancha: Cancha }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(cancha.nombre)
  const [v4000, setV4000] = useState(String(cancha.balones_v4000))
  const [v5000, setV5000] = useState(String(cancha.balones_v5000))
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function guardar() {
    if (!nombre.trim()) {
      setError('Ponle un nombre a la cancha.')
      return
    }
    setGuardando(true)
    setError(null)

    const { error } = await supabase
      .from('canchas')
      .update({
        nombre: nombre.trim(),
        balones_v4000: Number(v4000) || 0,
        balones_v5000: Number(v5000) || 0,
      })
      .eq('id', cancha.id)

    setGuardando(false)

    if (error) {
      setError('Error al guardar: ' + error.message)
      return
    }
    setEditando(false)
    router.refresh()
  }

  function cancelar() {
    setEditando(false)
    setError(null)
    setNombre(cancha.nombre)
    setV4000(String(cancha.balones_v4000))
    setV5000(String(cancha.balones_v5000))
  }

  async function borrar() {
    if (!confirm(`¿Borrar la cancha "${cancha.nombre}"?`)) return
    const { error } = await supabase.from('canchas').delete().eq('id', cancha.id)
    if (error) {
      setError(mensajeErrorBorrado(error, cancha.nombre))
      return
    }
    router.refresh()
  }

  const tieneV5000 = cancha.balones_v5000 > 0
  const pocosV4000 = cancha.disponiblesV4000 < cancha.balones_v4000
  const pocosV5000 = cancha.disponiblesV5000 < cancha.balones_v5000

  if (editando) {
    return (
      <div className="border border-[var(--verde)] bg-[var(--verde-claro)] rounded-lg p-3 w-56">
        <label className="block text-[10px] font-medium text-gray-500 mb-1">Nombre de la cancha</label>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          autoFocus
          className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm mb-2 bg-white"
        />

        <div className="flex gap-2 mb-2">
          <div className="flex-1">
            <label className="block text-[10px] font-medium text-gray-500 mb-1">Balones V4000</label>
            <input
              type="number"
              min={0}
              value={v4000}
              onChange={(e) => setV4000(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm bg-white"
            />
          </div>
          <div className="flex-1">
            <label className="block text-[10px] font-medium text-gray-500 mb-1">Balones V5000</label>
            <input
              type="number"
              min={0}
              value={v5000}
              onChange={(e) => setV5000(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm bg-white"
            />
          </div>
        </div>

        {error && <p className="text-xs text-[var(--rojo)] mb-2">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={guardar}
            disabled={guardando}
            className="text-xs bg-[var(--verde-oscuro)] text-white rounded-md px-3 py-1.5 hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <button onClick={cancelar} className="text-xs text-gray-500 px-2">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="border border-gray-200 rounded-lg p-3 w-56">
      <div className="flex justify-between items-start mb-1.5">
        <p className="text-sm font-medium">{cancha.nombre}</p>
        <button
          onClick={borrar}
          className="text-gray-400 hover:text-[var(--rojo)] text-xs shrink-0"
          aria-label={`Borrar ${cancha.nombre}`}
          title="Borrar cancha"
        >
          ✕
        </button>
      </div>

      <p className={`text-xs ${pocosV4000 ? 'text-[var(--rojo)]' : 'text-gray-500'}`}>
        V4000: {cancha.disponiblesV4000} disponibles <span className="text-gray-400">(de {cancha.balones_v4000})</span>
      </p>
      {tieneV5000 && (
        <p className={`text-xs ${pocosV5000 ? 'text-[var(--rojo)]' : 'text-gray-500'}`}>
          V5000: {cancha.disponiblesV5000} disponibles <span className="text-gray-400">(de {cancha.balones_v5000})</span>
        </p>
      )}

      {error && <p className="text-xs text-[var(--rojo)] mt-1">{error}</p>}

      <button
        onClick={() => setEditando(true)}
        className="text-xs text-[var(--verde-oscuro)] font-medium hover:underline mt-2"
      >
        Editar
      </button>
    </div>
  )
}
