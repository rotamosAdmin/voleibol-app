'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import FormField from '@/components/ui/FormField'
import { POSICIONES, type Posicion } from '@/lib/posicionesDeportista'
import { guardarDorsalYPosicionesDeportista } from './actions'

export type PosicionDeportista = { posicion: string; esPrincipal: boolean }

// Issue #281: dorsal de camiseta (fijo por asignación a equipo, es el que
// se muestra en la ficha) y las posiciones en las que puede jugar — no cabe
// inline en la fila estrecha de DeportistasEquipo, de ahí el Modal (issue #203).
export default function ModalDorsalPosiciones({
  equipoDeportistaId,
  nombre,
  dorsalCamiseta,
  posiciones,
  onCerrar,
  onGuardado,
}: {
  equipoDeportistaId: string
  nombre: string
  dorsalCamiseta: number | null
  posiciones: PosicionDeportista[]
  onCerrar: () => void
  onGuardado: () => void
}) {
  const [dorsal, setDorsal] = useState(dorsalCamiseta !== null ? String(dorsalCamiseta) : '')
  const [seleccionadas, setSeleccionadas] = useState<Set<Posicion>>(
    new Set(posiciones.map((p) => p.posicion as Posicion))
  )
  const [principal, setPrincipal] = useState<Posicion | null>(
    (posiciones.find((p) => p.esPrincipal)?.posicion as Posicion) ?? null
  )
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  function alternar(valor: Posicion) {
    setSeleccionadas((actual) => {
      const nuevo = new Set(actual)
      if (nuevo.has(valor)) {
        nuevo.delete(valor)
        if (principal === valor) setPrincipal(null)
      } else {
        nuevo.add(valor)
        if (nuevo.size === 1) setPrincipal(valor)
      }
      return nuevo
    })
  }

  async function guardar() {
    setError(null)
    setGuardando(true)

    const resultado = await guardarDorsalYPosicionesDeportista(
      equipoDeportistaId,
      dorsal.trim() === '' ? null : Number(dorsal),
      [...seleccionadas].map((posicion) => ({ posicion, esPrincipal: posicion === principal }))
    )

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onGuardado()
  }

  return (
    <Modal titulo={`Dorsal y posiciones — ${nombre}`} onCerrar={onCerrar}>
      <div className="flex flex-col gap-4">
        <FormField label="Dorsal de camiseta" htmlFor="dorsal-camiseta">
          <input
            id="dorsal-camiseta"
            type="number"
            min={0}
            value={dorsal}
            onChange={(e) => setDorsal(e.target.value)}
            className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club"
          />
        </FormField>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium font-body text-ink">Posiciones</span>
          {POSICIONES.map((p) => (
            <label key={p.valor} className="flex items-center justify-between gap-3 text-sm font-body text-ink">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={seleccionadas.has(p.valor)}
                  onChange={() => alternar(p.valor)}
                />
                {p.etiqueta}
              </span>
              {seleccionadas.has(p.valor) && (
                <label className="flex items-center gap-1 text-xs text-text-secondary">
                  <input
                    type="radio"
                    name="posicion-principal"
                    checked={principal === p.valor}
                    onChange={() => setPrincipal(p.valor)}
                  />
                  Principal
                </label>
              )}
            </label>
          ))}
        </div>

        {error && <p className="text-sm font-body text-danger">{error}</p>}

        <div className="flex gap-2">
          <PrimaryButton type="button" onClick={guardar} disabled={guardando} className="flex-1">
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando} className="flex-1">
            Cancelar
          </SecondaryButton>
        </div>
      </div>
    </Modal>
  )
}
