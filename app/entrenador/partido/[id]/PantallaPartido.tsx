'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Send, TriangleAlert } from 'lucide-react'
import { formatoFecha } from '@/lib/formatoFecha'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'
import TrainingSessionHeader from '@/components/ui/TrainingSessionHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import ActionRow from '@/components/ui/ActionRow'
import CounterField from '@/components/ui/CounterField'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { actualizarBalonesEntregados, actualizarDevolucionBalones } from './actions'

type Partido = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  /** Issue #438: dirección postal de un partido de visitante, para "Cómo llegar" (issue #534). */
  direccion?: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  balones_entregados: number | null
  todos_devueltos: boolean | null
  balones_no_devueltos: number
  fecha_hora: string
  equipo_nombre: string
  cancha_nombre: string | null
  pabellon_nombre: string | null
  pabellon_direccion?: string | null
}

// Estados desde los que todavía tiene sentido pedir un aplazamiento — mismo
// catálogo que ESTADOS_PARTIDO_CON_APLAZAMIENTO_DISPONIBLE en
// lib/operaciones/crearSolicitud.ts (mantener en sincronía si cambia).
const ESTADOS_CON_APLAZAMIENTO_DISPONIBLE = ['pendiente_programacion', 'confirmado']

/**
 * Detalle del partido de un entrenador (issue #347, Fase 5 del análisis
 * #239) — ver/solicitar aplazamiento/reportar incidencia, más los balones
 * del club cuando se juega como local (docs/CURRENT_STATE.md "Partidos
 * (administración)": quedaron fuera del alta administrativa a propósito,
 * para esta pantalla). Mismo patrón general que PantallaSesion, pero sin su
 * complejidad de fusión/sustitución/auto-ajuste de balones: un partido no
 * se reasigna ni se fusiona con otro.
 */
export default function PantallaPartido({ partido }: { partido: Partido }) {
  const [estado, setEstado] = useState(partido.estado)
  const [balonesEntregados, setBalonesEntregados] = useState(partido.balones_entregados ?? 0)
  const [todosDevueltos, setTodosDevueltos] = useState(partido.todos_devueltos ?? true)
  const [balonesNoDevueltos, setBalonesNoDevueltos] = useState(partido.balones_no_devueltos)
  const [error, setError] = useState<string | null>(null)

  const [mostrarAplazamiento, setMostrarAplazamiento] = useState(false)
  const [motivoAplazamiento, setMotivoAplazamiento] = useState('')
  const [enviandoAplazamiento, setEnviandoAplazamiento] = useState(false)
  const [errorAplazamiento, setErrorAplazamiento] = useState<string | null>(null)

  const cancelado = estado === 'cancelado'
  const aplazado = estado === 'aplazado'
  const balonesBloqueados = cancelado || aplazado
  const puedeSolicitarAplazamiento = ESTADOS_CON_APLAZAMIENTO_DISPONIBLE.includes(estado)

  function cambiarBalonesEntregados(delta: number) {
    const nuevo = Math.max(0, balonesEntregados + delta)
    setBalonesEntregados(nuevo)
    actualizarBalonesEntregados(partido.id, nuevo).then((resultado) => {
      if (!resultado.ok) setError(resultado.error)
      else setError(null)
    })
  }

  function guardarDevolucion(nuevoTodosDevueltos: boolean, nuevoBalonesNoDevueltos: number) {
    setTodosDevueltos(nuevoTodosDevueltos)
    setBalonesNoDevueltos(nuevoBalonesNoDevueltos)
    actualizarDevolucionBalones(partido.id, nuevoTodosDevueltos, nuevoBalonesNoDevueltos).then((resultado) => {
      if (!resultado.ok) setError(resultado.error)
      else setError(null)
    })
  }

  function cambiarBalonesNoDevueltos(delta: number) {
    const nuevo = Math.min(balonesEntregados, Math.max(0, balonesNoDevueltos + delta))
    guardarDevolucion(false, nuevo)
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

    const resultado = await crearSolicitud(motivoAplazamiento, partido.id)

    setEnviandoAplazamiento(false)

    if (!resultado.ok) {
      setErrorAplazamiento(resultado.error)
      return
    }
    setEstado('solicitud_aplazamiento')
    setMostrarAplazamiento(false)
    setMotivoAplazamiento('')
  }

  const badge = { texto: ETIQUETA_ESTADO_PARTIDO[estado] ?? estado, tono: TONO_ESTADO_PARTIDO[estado] ?? 'neutral' }
  const subtitulo = [partido.jornada, partido.competicion].filter(Boolean).join(' · ') || undefined

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/entrenador/partido"
          className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Volver a Partidos
        </Link>

        <div className="rounded-lg border border-line bg-surface p-6">
          <TrainingSessionHeader
            fechaEtiqueta={formatoFecha(partido.fecha_hora)}
            equipoNombre={`${partido.equipo_nombre} vs ${partido.rival}`}
            subtitulo={subtitulo}
            pabellonNombre={partido.es_local ? partido.pabellon_nombre : null}
            canchaNombre={partido.es_local ? partido.cancha_nombre : null}
            lugarTexto={partido.es_local ? null : partido.lugar ?? 'Visitante'}
            estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
            cancelada={cancelado}
            enlaceComoLlegar={
              // Mismo criterio que DetalleProximoPartidoModal de Deportista: como
              // local, dirección/nombre del pabellón; como visitante,
              // partidos.direccion con `lugar` de respaldo (nunca "Visitante").
              partido.es_local
                ? enlaceComoLlegar(partido.pabellon_direccion ?? null, partido.pabellon_nombre)
                : enlaceComoLlegar(partido.direccion ?? null, partido.lugar)
            }
          />

          {partido.es_local && (
            <>
              <hr className="my-6 border-t border-line" />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <CounterField
                  titulo="Balones entregados"
                  valor={balonesEntregados}
                  onDecrementar={() => cambiarBalonesEntregados(-1)}
                  onIncrementar={() => cambiarBalonesEntregados(1)}
                  disabled={balonesBloqueados}
                  etiquetaDecrementar="Restar balón entregado"
                  etiquetaIncrementar="Sumar balón entregado"
                />
                {!todosDevueltos && (
                  <CounterField
                    titulo="Balones no devueltos"
                    valor={balonesNoDevueltos}
                    onDecrementar={() => cambiarBalonesNoDevueltos(-1)}
                    onIncrementar={() => cambiarBalonesNoDevueltos(1)}
                    disabled={balonesBloqueados}
                    etiquetaDecrementar="Restar balón no devuelto"
                    etiquetaIncrementar="Sumar balón no devuelto"
                  />
                )}
              </div>

              <label className="mt-4 flex items-center gap-2 font-body text-sm text-ink">
                <input
                  type="checkbox"
                  checked={todosDevueltos}
                  disabled={balonesBloqueados}
                  onChange={(e) => guardarDevolucion(e.target.checked, 0)}
                  className="rounded border-line"
                />
                Todos los balones han sido devueltos
              </label>
            </>
          )}

          <hr className="my-6 border-t border-line" />

          {error && <p className="mb-3 font-body text-sm text-danger">{error}</p>}

          <ActionRow
            acciones={[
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
                href: `/entrenador/incidencia/nueva?partidoId=${partido.id}`,
              },
            ]}
          />
        </div>

        {mostrarAplazamiento && (
          <Modal titulo="Solicitar aplazamiento" onCerrar={cerrarAplazamiento}>
            <div className="flex flex-col gap-3">
              <FormField label="Motivo" htmlFor="aplazamiento-motivo">
                <textarea
                  id="aplazamiento-motivo"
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
      </div>
    </div>
  )
}
