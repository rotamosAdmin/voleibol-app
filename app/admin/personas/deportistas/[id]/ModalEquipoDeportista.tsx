'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import FormField from '@/components/ui/FormField'
import CamposDorsalPosiciones, {
  useDorsalPosiciones,
  type PosicionDeportista,
} from '@/app/admin/temporadas/[id]/equipos/[equipoId]/CamposDorsalPosiciones'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { asignarEquipoDeportista, cambiarEquipoDeportista } from './actions'

export type EquipoSeleccionable = { id: string; nombre: string; categoria: string | null }

/**
 * Asignar o cambiar el equipo de un deportista desde su ficha (feature
 * #638), en un `Modal` como `ModalDorsalPosiciones` (issue #203). Al
 * cambiar, `altaActual` precarga el dorsal y las posiciones del alta
 * anterior, editables antes de guardar.
 */
export default function ModalEquipoDeportista({
  personaId,
  nombre,
  equipos,
  altaActual,
  onCerrar,
  onGuardado,
}: {
  personaId: string
  nombre: string
  /** Equipos de la temporada activa. */
  equipos: EquipoSeleccionable[]
  altaActual: {
    equipoDeportistaId: string
    equipoId: string
    equipoNombre: string
    dorsal: number | null
    posiciones: PosicionDeportista[]
  } | null
  onCerrar: () => void
  onGuardado: () => void
}) {
  const opciones = equipos.filter((e) => e.id !== altaActual?.equipoId)
  const [equipoId, setEquipoId] = useState('')
  const estado = useDorsalPosiciones(altaActual?.dorsal ?? null, altaActual?.posiciones ?? [])
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    if (!equipoId) {
      setError('Selecciona un equipo.')
      return
    }
    setError(null)
    setGuardando(true)

    const resultado = altaActual
      ? await cambiarEquipoDeportista(altaActual.equipoDeportistaId, equipoId, estado.dorsalNumero, estado.posiciones)
      : await asignarEquipoDeportista(personaId, equipoId, estado.dorsalNumero, estado.posiciones)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onGuardado()
  }

  return (
    <Modal titulo={`${altaActual ? 'Cambiar de equipo' : 'Asignar equipo'} — ${nombre}`} onCerrar={() => !guardando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        {altaActual && (
          <p className="font-body text-sm text-text-secondary">
            El alta en {altaActual.equipoNombre} se cerrará hoy y quedará en el historial.
          </p>
        )}

        <FormField label={altaActual ? 'Nuevo equipo' : 'Equipo'} htmlFor="equipo-deportista">
          <select
            id="equipo-deportista"
            value={equipoId}
            onChange={(e) => setEquipoId(e.target.value)}
            className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club"
          >
            <option value="">Selecciona…</option>
            {opciones.map((e) => (
              <option key={e.id} value={e.id}>
                {e.categoria ? `${e.nombre} · ${etiquetaDe(CATEGORIAS, e.categoria)}` : e.nombre}
              </option>
            ))}
          </select>
        </FormField>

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
