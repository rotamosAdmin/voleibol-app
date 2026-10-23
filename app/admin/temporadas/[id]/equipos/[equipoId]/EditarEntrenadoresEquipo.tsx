'use client'

import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { useState } from 'react'
import { actualizarEntrenadoresEquipo } from './actions'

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

  async function guardar() {
    setGuardando(true)
    setError(null)

    const resultado = await actualizarEntrenadoresEquipo(equipoId, principal, segundo)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEditando(false)
  }

  if (!editando) {
    return (
      <button onClick={() => setEditando(true)} className="text-xs text-text-secondary hover:underline">
        Editar entrenadores
      </button>
    )
  }

  return (
    <div className="bg-marfil border border-line rounded-lg p-3 mt-2">
      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs text-text-secondary mb-1">Entrenador principal</label>
          <select value={principal} onChange={(e) => setPrincipal(e.target.value)} className="border border-line rounded-lg px-2 py-1.5 text-sm">
            <option value="">Sin asignar</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-text-secondary mb-1">Segundo entrenador</label>
          <select value={segundo} onChange={(e) => setSegundo(e.target.value)} className="border border-line rounded-lg px-2 py-1.5 text-sm">
            <option value="">Sin asignar</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <PrimaryButton type="button" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </PrimaryButton>
        <SecondaryButton type="button" onClick={() => setEditando(false)}>Cancelar</SecondaryButton>
      </div>
      {error && <p className="text-xs text-danger mt-2">{error}</p>}
    </div>
  )
}
