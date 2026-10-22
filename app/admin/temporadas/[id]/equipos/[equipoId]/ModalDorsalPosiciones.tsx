'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import CamposDorsalPosiciones, { useDorsalPosiciones, type PosicionDeportista } from './CamposDorsalPosiciones'
import { guardarDorsalYPosicionesDeportista } from './deportistasActions'
import { CAPITANIAS, esCapitania, etiquetaCapitania, type Capitania } from '@/lib/capitaniaEquipo'

export type { PosicionDeportista }

/**
 * Feature #640: capitanía del alta, solo desde la ficha del equipo (que
 * conoce a los titulares actuales para avisar de la transferencia). Sin
 * esta prop (ficha del deportista) el modal no la muestra ni la cambia.
 */
export type CapitaniaModal = {
  actual: Capitania | null
  generoEquipo: string | null
  /** Nombre de quien tiene hoy cada cargo en el equipo, si es otra persona. */
  titularesOtros: Partial<Record<Capitania, string>>
}

// Issue #281: dorsal de camiseta (fijo por asignación a equipo, es el que
// se muestra en la ficha) y las posiciones en las que puede jugar — no cabe
// inline en la fila estrecha de DeportistasEquipo, de ahí el Modal (issue #203).
// Reutilizado tal cual desde la ficha del deportista (feature #638).
export default function ModalDorsalPosiciones({
  equipoDeportistaId,
  nombre,
  dorsalCamiseta,
  posiciones,
  capitania,
  onCerrar,
  onGuardado,
}: {
  equipoDeportistaId: string
  nombre: string
  dorsalCamiseta: number | null
  posiciones: PosicionDeportista[]
  capitania?: CapitaniaModal
  onCerrar: () => void
  onGuardado: () => void
}) {
  const estado = useDorsalPosiciones(dorsalCamiseta, posiciones)
  const [capitaniaElegida, setCapitaniaElegida] = useState<Capitania | null>(capitania?.actual ?? null)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    setError(null)
    setGuardando(true)

    const resultado = capitania
      ? await guardarDorsalYPosicionesDeportista(equipoDeportistaId, estado.dorsalNumero, estado.posiciones, capitaniaElegida)
      : await guardarDorsalYPosicionesDeportista(equipoDeportistaId, estado.dorsalNumero, estado.posiciones)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onGuardado()
  }

  return (
    <Modal titulo={`${capitania ? 'Dorsal, posiciones y capitanía' : 'Dorsal y posiciones'} — ${nombre}`} onCerrar={() => !guardando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <CamposDorsalPosiciones estado={estado} />

        {capitania && (
          <FormField
            label="Capitanía"
            htmlFor="capitania"
            helper={
              capitaniaElegida && capitania.titularesOtros[capitaniaElegida]
                ? `Sustituye a ${capitania.titularesOtros[capitaniaElegida]}, que quedará sin capitanía.`
                : undefined
            }
          >
            <select
              id="capitania"
              value={capitaniaElegida ?? ''}
              onChange={(e) => setCapitaniaElegida(esCapitania(e.target.value) ? e.target.value : null)}
              className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club"
            >
              <option value="">Ninguna</option>
              {CAPITANIAS.map((c) => (
                <option key={c.valor} value={c.valor}>{etiquetaCapitania(c.valor, capitania.generoEquipo)}</option>
              ))}
            </select>
          </FormField>
        )}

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
