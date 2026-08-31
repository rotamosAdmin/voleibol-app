'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

export default function FormularioCancha({ pabellonId }: { pabellonId: string }) {
  const [mostrar, setMostrar] = useState(false)
  const [nombre, setNombre] = useState('')
  const [v4000, setV4000] = useState('')
  const [v5000, setV5000] = useState('')
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function anadirCancha(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('Ponle un nombre a la cancha.')
      return
    }

    const { error } = await supabase
      .from('canchas')
      .insert({
        pabellon_id: pabellonId,
        nombre: nombre.trim(),
        balones_v4000: Number(v4000) || 0,
        balones_v5000: Number(v5000) || 0,
      })

    if (error) {
      setError('No se ha podido añadir: ' + error.message)
      return
    }

    setNombre('')
    setV4000('')
    setV5000('')
    setMostrar(false)
    setError(null)
    router.refresh()
  }

  if (!mostrar) {
    return (
      <button
        onClick={() => setMostrar(true)}
        className="text-xs text-gray-600 border border-dashed border-gray-300 rounded-lg px-2.5 py-1 hover:bg-[var(--verde-claro)] transition-colors"
      >
        + Añadir otra cancha
      </button>
    )
  }

  return (
    <form onSubmit={anadirCancha} className="flex items-center gap-2 flex-wrap">
      <input
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        placeholder="Pista 3"
        autoFocus
        className="border border-gray-300 rounded-lg px-2.5 py-1 text-xs w-24"
      />
      <input
        type="number"
        min={0}
        value={v4000}
        onChange={(e) => setV4000(e.target.value)}
        placeholder="V4000"
        className="border border-gray-300 rounded-lg px-2.5 py-1 text-xs w-20"
      />
      <input
        type="number"
        min={0}
        value={v5000}
        onChange={(e) => setV5000(e.target.value)}
        placeholder="V5000"
        className="border border-gray-300 rounded-lg px-2.5 py-1 text-xs w-20"
      />
      <button type="submit" className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-1">
        Añadir
      </button>
      <button
        type="button"
        onClick={() => { setMostrar(false); setError(null) }}
        className="text-xs text-gray-500"
      >
        Cancelar
      </button>
      {error && <p className="text-xs text-[var(--rojo)] w-full">{error}</p>}
    </form>
  )
}
