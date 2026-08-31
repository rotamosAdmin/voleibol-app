'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

type Entrenador = { id: string; nombre: string }

export default function EditarEntrenadoresEquipo({
  equipoId, entrenadores, principalActual, segundoActual,
}: {
  equipoId: string
  entrenadores: Entrenador[]
  principalActual: string | null
  segundoActual: string | null
}) {
  const [editando, setEditando] = useState(false)
  const [principal, setPrincipal] = useState(principalActual ?? '')
  const [segundo, setSegundo] = useState(segundoActual ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function guardar() {
    setGuardando(true)
    setError(null)

    const { error } = await supabase
      .from('equipos')
      .update({
        entrenador_principal_id: principal || null,
        entrenador_secundario_id: segundo || null,
      })
      .eq('id', equipoId)

    setGuardando(false)

    if (error) {
      setError('No se ha podido guardar: ' + error.message)
      return
    }

    setEditando(false)
    router.refresh()
  }

  if (!editando) {
    return (
      <button onClick={() => setEditando(true)} className="text-xs text-gray-500 hover:underline">
        Editar entrenadores
      </button>
    )
  }

  return (
    <div className="bg-gray-50 border border-[#DCEAD1] rounded-xl p-3 mt-2">
      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Entrenador principal</label>
          <select value={principal} onChange={(e) => setPrincipal(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
            <option value="">Sin asignar</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Segundo entrenador</label>
          <select value={segundo} onChange={(e) => setSegundo(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
            <option value="">Sin asignar</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <button onClick={guardar} disabled={guardando} className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-2 disabled:opacity-50">
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        <button onClick={() => setEditando(false)} className="text-xs text-gray-500">Cancelar</button>
      </div>
      {error && <p className="text-xs text-[var(--rojo)] mt-2">{error}</p>}
    </div>
  )
}
