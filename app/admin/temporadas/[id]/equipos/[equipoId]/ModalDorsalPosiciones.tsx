'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import CamposDorsalPosiciones, { useDorsalPosiciones, type PosicionDeportista } from './CamposDorsalPosiciones'
import { guardarDorsalYPosicionesDeportista } from './actions'

export type { PosicionDeportista }

// Issue #281: dorsal de camiseta (fijo por asignación a equipo, es el que
// se muestra en la ficha) y las posiciones en las que puede jugar — no cabe
// inline en la fila estrecha de DeportistasEquipo, de ahí el Modal (issue #203).
// Reutilizado tal cual desde la ficha del deportista (feature #638).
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
  const estado = useDorsalPosiciones(dorsalCamiseta, posiciones)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    setError(null)
    setGuardando(true)

    const resultado = await guardarDorsalYPosicionesDeportista(equipoDeportistaId, estado.dorsalNumero, estado.posiciones)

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
        <CamposDorsalPosiciones estado={estado} />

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
