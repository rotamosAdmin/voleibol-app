'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import type { SeleccionEquipos } from '@/lib/webPublica/seleccionEquipos'

type ModalElegirEquiposProps = {
  equipos: { id: string; nombre: string }[]
  /** Elección actual, para precargarla al cambiarla; `null` en la primera visita. */
  actual: SeleccionEquipos | null
  onElegir: (seleccion: SeleccionEquipos) => void
  onCerrar: () => void
}

/**
 * "¿Qué quieres consultar?" de la web pública (feature #728): todo el club o
 * uno o varios equipos. La primera visita lo abre sola; después, "Cambiar
 * equipos" de la cabecera. Las casillas son las mismas que la tarjeta
 * "Equipos" de `ListaClasificaciones`.
 */
export default function ModalElegirEquipos({ equipos, actual, onElegir, onCerrar }: ModalElegirEquiposProps) {
  const [modo, setModo] = useState<SeleccionEquipos['modo']>(actual?.modo ?? 'club')
  const [ids, setIds] = useState<string[]>(actual?.modo === 'equipos' ? actual.ids : [])

  function conmutar(id: string) {
    setIds((previos) => (previos.includes(id) ? previos.filter((i) => i !== id) : [...previos, id]))
  }

  const sinEquipos = modo === 'equipos' && ids.length === 0

  return (
    <Modal titulo="¿Qué quieres consultar?" onCerrar={onCerrar} ancho="md" conCerrar>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Equipos a consultar</legend>
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-4 py-3 hover:bg-marfil">
          <input type="radio" name="modo" checked={modo === 'club'} onChange={() => setModo('club')} className="h-4 w-4 shrink-0 accent-club" />
          <span className="font-body text-sm font-medium text-ink">Todo el club</span>
        </label>
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-4 py-3 hover:bg-marfil">
          <input type="radio" name="modo" checked={modo === 'equipos'} onChange={() => setModo('equipos')} className="h-4 w-4 shrink-0 accent-club" />
          <span className="font-body text-sm font-medium text-ink">Uno o varios equipos</span>
        </label>
      </fieldset>

      {modo === 'equipos' && (
        <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {equipos.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-marfil">
                <input type="checkbox" checked={ids.includes(e.id)} onChange={() => conmutar(e.id)} className="h-4 w-4 shrink-0 accent-club" />
                <span className="min-w-0 truncate font-body text-sm font-medium text-ink">{e.nombre}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 font-body text-xs text-text-secondary">Se recordará en este dispositivo. Puedes cambiarlo cuando quieras.</p>

      <PrimaryButton
        type="button"
        className="mt-4 w-full"
        disabled={sinEquipos}
        onClick={() => onElegir(modo === 'club' ? { modo: 'club' } : { modo: 'equipos', ids })}
      >
        Ver partidos
      </PrimaryButton>
    </Modal>
  )
}
