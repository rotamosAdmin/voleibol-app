'use client'

import { useState } from 'react'
import { Search, Users } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import type { PersonaVinculable } from '@/lib/personas/personasVinculables'

export type { PersonaVinculable }

/**
 * Buscador de una persona ya existente en el club, para vincularla a un rol
 * adicional sin crear una segunda persona/usuario (issue #304) — mismo
 * patrón visual que el buscador de `AdminPageHeader`, filtrado en cliente
 * como el resto de listados de `/admin/personas`.
 */
export default function SelectorPersonaExistente({
  personas,
  onSeleccionar,
  onCerrar,
}: {
  personas: PersonaVinculable[]
  onSeleccionar: (persona: PersonaVinculable) => void
  onCerrar: () => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const q = busqueda.trim().toLowerCase()
  const filtradas = q
    ? personas.filter(
        (p) =>
          p.nombre.toLowerCase().includes(q) ||
          p.email?.toLowerCase().includes(q) ||
          p.username?.toLowerCase().includes(q)
      )
    : personas

  return (
    <Modal titulo="Buscar persona" onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={18} aria-hidden="true" />
          <input
            autoFocus
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, email o usuario…"
            className="h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </div>

        <div className="flex max-h-72 flex-col divide-y divide-line overflow-y-auto">
          {filtradas.length === 0 && (
            <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin resultados" descripcion="Ninguna persona coincide con la búsqueda." />
          )}
          {filtradas.map((persona) => (
            <button
              key={persona.id}
              type="button"
              onClick={() => onSeleccionar(persona)}
              className="flex flex-col items-start gap-0.5 py-2 text-left font-body text-sm text-ink hover:bg-marfil"
            >
              <span className="font-medium">{persona.nombre}</span>
              <span className="text-text-secondary">{persona.email ?? persona.username ?? '—'}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}
