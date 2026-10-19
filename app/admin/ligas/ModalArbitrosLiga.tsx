'use client'

import { useState } from 'react'
import Link from 'next/link'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { NivelAsignacion } from '@/lib/ligas/arbitrosLiga'
import type { ArbitroOpcion } from '@/lib/ligas/arbitrosLigaDb'
import { guardarArbitrosDelObjetivoLiga } from './arbitrosActions'

/**
 * Árbitros de una edición, una jornada o un partido (feature #875, épica
 * #871), desde la ventana de la competición. Se marcan los árbitros directos
 * de ese objetivo; los que ya cubren por un nivel superior (la edición
 * completa o la jornada) se listan aparte, solo como información: se quitan
 * en su nivel. El servidor rechaza una temporada cerrada.
 */
export default function ModalArbitrosLiga({
  titulo,
  nivel,
  objetivoId,
  arbitros,
  seleccionados,
  heredados,
  onGuardado,
  onCerrar,
}: {
  titulo: string
  nivel: NivelAsignacion
  objetivoId: string
  arbitros: ArbitroOpcion[]
  /** Árbitros asignados directamente a este objetivo. */
  seleccionados: string[]
  /** Quién lo cubre ya por un nivel superior, con ese nivel («Edición completa»). */
  heredados: { nombre: string; desde: string }[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [elegidos, setElegidos] = useState(seleccionados)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function alternar(personaId: string) {
    setElegidos((actual) => (actual.includes(personaId) ? actual.filter((id) => id !== personaId) : [...actual, personaId]))
  }

  async function guardar() {
    if (procesando) return
    setProcesando(true)
    setError(null)
    try {
      const resultado = await guardarArbitrosDelObjetivoLiga(nivel, objetivoId, elegidos)
      if (resultado.ok) {
        onGuardado('Árbitros guardados.')
        return
      }
      setError(resultado.error)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setProcesando(false)
    }
  }

  return (
    <Modal titulo={titulo} onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        {arbitros.length === 0 ? (
          <p className="font-body text-sm text-text-secondary">
            Todavía no hay árbitros dados de alta. Dalos de alta en la pestaña Árbitros de{' '}
            <Link href="/admin/personas" className="font-medium text-club hover:underline">
              Personas
            </Link>
            .
          </p>
        ) : (
          <fieldset className="flex flex-col gap-2" disabled={procesando}>
            <legend className="mb-1 font-body text-sm font-medium text-ink">Árbitros</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {arbitros.map((a) => (
                <label key={a.personaId} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-body text-sm text-ink">
                  <input type="checkbox" checked={elegidos.includes(a.personaId)} onChange={() => alternar(a.personaId)} />
                  <span>{a.nombre}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {heredados.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="font-body text-sm font-medium text-ink">Ya lo cubren</p>
            <ul className="font-body text-sm text-text-secondary">
              {heredados.map((h, i) => (
                <li key={`${h.nombre}-${i}`}>
                  {h.nombre} · {h.desde}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" onClick={guardar} disabled={procesando || arbitros.length === 0}>
            {procesando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
