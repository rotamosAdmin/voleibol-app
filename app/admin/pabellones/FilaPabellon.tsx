'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import FormularioCancha from './FormularioCancha'
import FilaCancha from './FilaCancha'

type Cancha = {
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
}
type Pabellon = { id: string; nombre: string; direccion: string | null; canchas: Cancha[] }

export default function FilaPabellon({ pabellon }: { pabellon: Pabellon }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(pabellon.nombre)
  const [direccion, setDireccion] = useState(pabellon.direccion ?? '')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function guardar() {
    if (!nombre.trim()) {
      setError('El nombre no puede quedar vacío.')
      return
    }
    setProcesando(true)
    setError(null)

    const { error } = await supabase
      .from('pabellones')
      .update({ nombre: nombre.trim(), direccion: direccion.trim() || null })
      .eq('id', pabellon.id)

    setProcesando(false)

    if (error) {
      setError('No se ha podido guardar: ' + error.message)
      return
    }

    setEditando(false)
    router.refresh()
  }

  async function borrar() {
    if (!confirm(`¿Borrar el pabellón "${pabellon.nombre}" y sus canchas? Esta acción no se puede deshacer.`)) return

    setProcesando(true)
    setError(null)

    const { error } = await supabase.from('pabellones').delete().eq('id', pabellon.id)

    setProcesando(false)

    if (error) {
      setError(mensajeErrorBorrado(error, pabellon.nombre))
      return
    }

    router.refresh()
  }

  return (
    <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
      {editando ? (
        <div className="flex flex-wrap gap-2 items-end mb-2">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
          />
          <input
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Dirección"
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
          />
          <button onClick={guardar} disabled={procesando} className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button
            onClick={() => { setEditando(false); setError(null); setNombre(pabellon.nombre); setDireccion(pabellon.direccion ?? '') }}
            className="text-xs text-gray-500 px-2"
          >
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex justify-between items-start mb-2">
          <div>
            <p className="text-sm font-medium">{pabellon.nombre}</p>
            {pabellon.direccion && <p className="text-xs text-gray-500">{pabellon.direccion}</p>}
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">
              Editar
            </button>
            <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">
              Borrar
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-[var(--rojo)] mb-2">{error}</p>}

      <div className="flex flex-wrap gap-4 mt-2">
        {pabellon.canchas.map((cancha) => (
          <FilaCancha key={cancha.id} cancha={cancha} />
        ))}
      </div>

      <div className="mt-3">
        <FormularioCancha pabellonId={pabellon.id} />
      </div>
    </div>
  )
}
