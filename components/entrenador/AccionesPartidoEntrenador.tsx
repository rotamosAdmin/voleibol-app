'use client'

import { useState } from 'react'
import { ArrowRight, Send, TriangleAlert } from 'lucide-react'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import ActionRow from '@/components/ui/ActionRow'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { reasignarPartido } from '@/app/entrenador/partido/[id]/actions'

// Estados desde los que todavía tiene sentido pedir un aplazamiento — mismo
// catálogo que ESTADOS_PARTIDO_CON_APLAZAMIENTO_DISPONIBLE en
// lib/operaciones/crearSolicitud.ts (mantener en sincronía si cambia).
const ESTADOS_CON_APLAZAMIENTO_DISPONIBLE = ['pendiente_programacion', 'confirmado']

export type ReasignacionPartido = {
  /** Entrenador elegido en el diálogo; `null` = "Deshacer reasignación". */
  elegidoId: string | null
  /** Nuevo `partidos.entrenador_real_id` — `null` si vuelve al asignado (reasignar al propio asignado equivale a deshacer, `reasignar_partido()`). */
  entrenadorRealId: string | null
  entrenadorRealNombre: string | null
}

type AccionesPartidoEntrenadorProps = {
  partidoId: string
  estado: string
  /** `partidos.entrenador_id`. */
  entrenadorAsignadoId: string | null
  /** `partidos.entrenador_real_id` — `null` = lo lleva el asignado (sin reasignar). */
  entrenadorRealId: string | null
  /** `entrenadores_activos()`, para el selector de reasignación. */
  entrenadores: { id: string; nombre: string }[]
  /** Tras reasignar o deshacer con éxito — quien lo monta decide si actualiza su estado, refresca o sale de la pantalla. */
  onReasignado: (reasignacion: ReasignacionPartido) => void
  /** Tras enviar con éxito la solicitud de aplazamiento (el partido pasa a `solicitud_aplazamiento`); la recarga de la pantalla la hace la acción. */
  onAplazamientoSolicitado?: () => void
}

/**
 * Acciones de un partido para el entrenador — Reasignar (con "Deshacer
 * reasignación"), Aplazamiento e Incidencia —, extraídas de `PantallaPartido`
 * (feature #587) por la feature #599 para reutilizarlas tal cual en el
 * detalle de un partido visitante del bloque Hoy (`BloqueHoyEntrenador`).
 * Mismo `ActionRow`, mismos diálogos (`Modal`) y mismas Server Actions
 * (`reasignarPartido`, `crearSolicitud`); los permisos los vuelve a
 * comprobar el servidor.
 */
export default function AccionesPartidoEntrenador({
  partidoId,
  estado,
  entrenadorAsignadoId,
  entrenadorRealId,
  entrenadores,
  onReasignado,
  onAplazamientoSolicitado,
}: AccionesPartidoEntrenadorProps) {
  // --- Reasignación ---
  const [mostrarReasignar, setMostrarReasignar] = useState(false)
  const [entrenadorElegido, setEntrenadorElegido] = useState('')
  const [reasignando, setReasignando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // --- Aplazamiento ---
  const [mostrarAplazamiento, setMostrarAplazamiento] = useState(false)
  const [motivoAplazamiento, setMotivoAplazamiento] = useState('')
  const [enviandoAplazamiento, setEnviandoAplazamiento] = useState(false)
  const [errorAplazamiento, setErrorAplazamiento] = useState<string | null>(null)

  const cancelado = estado === 'cancelado'
  const sustituido = entrenadorRealId !== null
  const responsableId = entrenadorRealId ?? entrenadorAsignadoId
  const puedeSolicitarAplazamiento = ESTADOS_CON_APLAZAMIENTO_DISPONIBLE.includes(estado)

  function cerrarReasignar() {
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    setError(null)
  }

  async function reasignar(elegidoId: string | null) {
    setReasignando(true)
    setError(null)

    const resultado = await reasignarPartido(partidoId, elegidoId)

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    const vuelveAlAsignado = elegidoId === null || elegidoId === entrenadorAsignadoId
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    onReasignado({
      elegidoId,
      entrenadorRealId: vuelveAlAsignado ? null : elegidoId,
      entrenadorRealNombre: vuelveAlAsignado ? null : entrenadores.find((en) => en.id === elegidoId)?.nombre ?? null,
    })
  }

  function cerrarAplazamiento() {
    setMostrarAplazamiento(false)
    setMotivoAplazamiento('')
    setErrorAplazamiento(null)
  }

  async function enviarAplazamiento() {
    if (!motivoAplazamiento.trim()) return
    setEnviandoAplazamiento(true)
    setErrorAplazamiento(null)

    const resultado = await crearSolicitud(motivoAplazamiento, partidoId)

    setEnviandoAplazamiento(false)

    if (!resultado.ok) {
      setErrorAplazamiento(resultado.error)
      return
    }
    setMostrarAplazamiento(false)
    setMotivoAplazamiento('')
    onAplazamientoSolicitado?.()
  }

  return (
    <>
      {error && !mostrarReasignar && <p className="mb-3 font-body text-sm text-danger">{error}</p>}

      <ActionRow
        acciones={[
          {
            icono: ArrowRight,
            etiqueta: 'Reasignar',
            descripcion: 'Cambiar entrenador',
            tono: 'club',
            onClick: () => setMostrarReasignar(true),
            disabled: cancelado,
          },
          {
            icono: Send,
            etiqueta: 'Aplazamiento',
            descripcion: puedeSolicitarAplazamiento ? 'Solicitar cambio de fecha' : 'No disponible',
            tono: 'club',
            onClick: () => setMostrarAplazamiento(true),
            disabled: !puedeSolicitarAplazamiento,
          },
          {
            icono: TriangleAlert,
            etiqueta: 'Incidencia',
            descripcion: 'Reportar problema',
            tono: 'info',
            href: `/entrenador/incidencia/nueva?partidoId=${partidoId}`,
          },
        ]}
      />
      {sustituido && (
        <button
          type="button"
          onClick={() => reasignar(null)}
          disabled={cancelado || reasignando}
          className="mt-2 font-body text-xs text-text-secondary hover:underline disabled:opacity-40"
        >
          Deshacer reasignación
        </button>
      )}

      {mostrarReasignar && (
        <Modal titulo={sustituido ? 'Cambiar sustitución' : 'Reasignar partido'} onCerrar={cerrarReasignar} conCerrar>
          <div className="flex flex-col gap-3">
            <p className="font-body text-sm text-text-secondary">¿Quién va a llevar este partido?</p>
            <select
              value={entrenadorElegido}
              onChange={(e) => setEntrenadorElegido(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
            >
              <option value="">Selecciona…</option>
              {entrenadores
                .filter((en) => en.id !== responsableId)
                .map((en) => (
                  <option key={en.id} value={en.id}>{en.nombre}</option>
                ))}
            </select>
            {error && <p className="font-body text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrarReasignar}>Volver</SecondaryButton>
              <PrimaryButton
                type="button"
                onClick={() => entrenadorElegido && reasignar(entrenadorElegido)}
                disabled={!entrenadorElegido || reasignando}
              >
                {reasignando ? '…' : 'OK'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}

      {mostrarAplazamiento && (
        <Modal titulo="Solicitar aplazamiento" onCerrar={cerrarAplazamiento} conCerrar>
          <div className="flex flex-col gap-3">
            <FormField label="Motivo" htmlFor={`aplazamiento-motivo-${partidoId}`}>
              <textarea
                id={`aplazamiento-motivo-${partidoId}`}
                value={motivoAplazamiento}
                onChange={(e) => setMotivoAplazamiento(e.target.value)}
                placeholder="Explica por qué necesitas aplazar este partido"
                rows={4}
                className="w-full rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            {errorAplazamiento && <p className="font-body text-sm text-danger">{errorAplazamiento}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrarAplazamiento}>Volver</SecondaryButton>
              <PrimaryButton
                type="button"
                onClick={enviarAplazamiento}
                disabled={!motivoAplazamiento.trim() || enviandoAplazamiento}
              >
                {enviandoAplazamiento ? '…' : 'Enviar solicitud'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
