'use client'

import { useState } from 'react'
import { Users } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import EmptyState from '@/components/ui/EmptyState'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { ficharComoDeportista } from './actions'

export type EquipoDisponible = { id: string; nombre: string; temporadaNombre: string }

export default function FormularioFicharDeportista({
  personaId,
  equiposDisponibles,
  onCerrar,
}: {
  personaId: string
  equiposDisponibles: EquipoDisponible[]
  onCerrar: () => void
}) {
  const [equipoId, setEquipoId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function fichar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!equipoId) {
      setError('Selecciona un equipo.')
      return
    }

    setError(null)
    setGuardando(true)

    const resultado = await ficharComoDeportista(personaId, equipoId)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onCerrar()
  }

  if (equiposDisponibles.length === 0) {
    return <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin equipos" descripcion="Todavía no hay ningún equipo dado de alta." />
  }

  return (
    <form onSubmit={fichar} className="flex flex-col gap-3">
      <FormField label="Equipo" htmlFor="fichar-equipo">
        <select
          id="fichar-equipo"
          value={equipoId}
          onChange={(e) => setEquipoId(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body text-ink focus:border-club focus:outline-none"
        >
          <option value="">Selecciona…</option>
          {equiposDisponibles.map((equipo) => (
            <option key={equipo.id} value={equipo.id}>
              {equipo.nombre} ({equipo.temporadaNombre})
            </option>
          ))}
        </select>
      </FormField>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Fichando…' : 'Fichar como deportista'}
      </PrimaryButton>
    </form>
  )
}
