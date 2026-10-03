'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Send, TriangleAlert } from 'lucide-react'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import CabeceraDetallePartido, { type PartidoCabeceraDetalle } from '@/components/deportista/CabeceraDetallePartido'
import StatusBadge from '@/components/ui/StatusBadge'
import ActionRow from '@/components/ui/ActionRow'
import CounterField from '@/components/ui/CounterField'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { actualizarBalonesEntregados, actualizarDevolucionBalones, reasignarPartido } from './actions'

type Partido = {
  id: string
  estado: string
  esLocal: boolean
  balonesEntregados: number | null
  todosDevueltos: boolean | null
  balonesNoDevueltos: number
  /** Feature #587: balones disponibles en todo el pabellón (`balones_disponibles_pabellon()`) — valor de "Balones entregados" mientras nadie lo toque. `null` si es visitante. */
  balonesPabellon: number | null
  entrenadorAsignadoId: string | null
  entrenadorAsignadoNombre: string | null
  /** `partidos.entrenador_real_id` — `null` = lo lleva el asignado (sin reasignar). */
  entrenadorRealId: string | null
  entrenadorRealNombre: string | null
  cabecera: PartidoCabeceraDetalle
}

// Estados desde los que todavía tiene sentido pedir un aplazamiento — mismo
// catálogo que ESTADOS_PARTIDO_CON_APLAZAMIENTO_DISPONIBLE en
// lib/operaciones/crearSolicitud.ts (mantener en sincronía si cambia).
const ESTADOS_CON_APLAZAMIENTO_DISPONIBLE = ['pendiente_programacion', 'confirmado']

type PantallaPartidoProps = {
  partido: Partido
  entrenadores: { id: string; nombre: string }[]
  usuarioId: string
  /** Admin o principal/segundo del equipo: siguen pudiendo entrar aunque reasignen el partido a un tercero. */
  accesoPermanente: boolean
  esAdmin: boolean
}

/**
 * Detalle del partido de un entrenador (issue #347; rediseñado en la
 * feature #587). Arriba, la misma composición que ve un deportista
 * (`CabeceraDetallePartido`, extraída de `DetalleProximoPartidoModal`) más
 * el estado del partido, sin "¿Asistirás?" ("Me encargo yo" va en la
 * feature #597). Debajo, quién lo lleva, los balones del club si se juega
 * como local y las acciones Reasignar / Aplazamiento / Incidencia.
 *
 * Reasignar funciona igual que en `PantallaSesion`: el partido sigue
 * visible para el asignado con "Sustituido por", y "Deshacer reasignación"
 * lo devuelve al asignado. Los balones solo los edita quien lo lleva ahora
 * (o el admin); "Balones entregados" arranca con el total del pabellón
 * (los partidos se juegan a cancha completa) hasta que alguien lo toque.
 */
export default function PantallaPartido({ partido, entrenadores, usuarioId, accesoPermanente, esAdmin }: PantallaPartidoProps) {
  const router = useRouter()

  const [estado, setEstado] = useState(partido.estado)
  const [balonesEntregados, setBalonesEntregados] = useState(partido.balonesEntregados ?? partido.balonesPabellon ?? 0)
  const [todosDevueltos, setTodosDevueltos] = useState(partido.todosDevueltos ?? true)
  const [balonesNoDevueltos, setBalonesNoDevueltos] = useState(partido.balonesNoDevueltos)
  const [error, setError] = useState<string | null>(null)

  // --- Reasignación ---
  const [mostrarReasignar, setMostrarReasignar] = useState(false)
  const [entrenadorRealId, setEntrenadorRealId] = useState(partido.entrenadorRealId)
  const [nombreEntrenadorReal, setNombreEntrenadorReal] = useState(partido.entrenadorRealNombre)
  const [entrenadorElegido, setEntrenadorElegido] = useState('')
  const [reasignando, setReasignando] = useState(false)

  // --- Aplazamiento ---
  const [mostrarAplazamiento, setMostrarAplazamiento] = useState(false)
  const [motivoAplazamiento, setMotivoAplazamiento] = useState('')
  const [enviandoAplazamiento, setEnviandoAplazamiento] = useState(false)
  const [errorAplazamiento, setErrorAplazamiento] = useState<string | null>(null)

  const cancelado = estado === 'cancelado'
  const aplazado = estado === 'aplazado'
  const sustituido = entrenadorRealId !== null
  const responsableId = entrenadorRealId ?? partido.entrenadorAsignadoId
  const puedeEditarBalones = esAdmin || responsableId === usuarioId
  const balonesBloqueados = cancelado || aplazado || !puedeEditarBalones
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

  function cerrarReasignar() {
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    setError(null)
  }

  async function confirmarReasignacion() {
    if (!entrenadorElegido) return
    setReasignando(true)
    setError(null)

    const resultado = await reasignarPartido(partido.id, entrenadorElegido)

    // Mismo criterio que PantallaSesion: si quien reasigna deja de tener
    // acceso al partido (un tercero que lo cede), vuelve al inicio.
    const sigueTeniendoAcceso =
      accesoPermanente || usuarioId === partido.entrenadorAsignadoId || usuarioId === entrenadorElegido
    if (resultado.ok && !sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    // Reasignar al propio asignado equivale a deshacer (reasignar_partido()).
    const esElAsignado = entrenadorElegido === partido.entrenadorAsignadoId
    setEntrenadorRealId(esElAsignado ? null : entrenadorElegido)
    setNombreEntrenadorReal(esElAsignado ? null : entrenadores.find((en) => en.id === entrenadorElegido)?.nombre ?? null)
    setMostrarReasignar(false)
    setEntrenadorElegido('')
  }

  async function deshacerReasignacion() {
    setReasignando(true)
    setError(null)

    const resultado = await reasignarPartido(partido.id, null)

    const sigueTeniendoAcceso = accesoPermanente || usuarioId === partido.entrenadorAsignadoId
    if (resultado.ok && !sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEntrenadorRealId(null)
    setNombreEntrenadorReal(null)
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

  // Mismo texto que la cabecera de PantallaSesion.
  const entrenadorEtiqueta =
    sustituido && nombreEntrenadorReal
      ? `Sustituido por: ${nombreEntrenadorReal}`
      : `Entrenador principal: ${partido.entrenadorAsignadoNombre ?? '—'}`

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
          <CabeceraDetallePartido
            partido={partido.cabecera}
            estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
            sinComoLlegar={cancelado}
          />

          <hr className="my-4 border-line" />

          <p className="font-body text-sm font-medium text-ink">{entrenadorEtiqueta}</p>

          {partido.esLocal && !puedeEditarBalones && !cancelado && !aplazado && (
            <p className="mt-3 rounded-lg border border-line bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
              Este partido lo lleva ahora {nombreEntrenadorReal ?? partido.entrenadorAsignadoNombre ?? 'otra persona'}, así
              que no puedes modificar los balones. Si necesitas hacerlo, reasígnatelo primero con el botón de abajo.
            </p>
          )}

          {partido.esLocal && (
            <>
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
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
                href: `/entrenador/incidencia/nueva?partidoId=${partido.id}`,
              },
            ]}
          />
          {sustituido && (
            <button
              type="button"
              onClick={deshacerReasignacion}
              disabled={cancelado || reasignando}
              className="mt-2 font-body text-xs text-text-secondary hover:underline disabled:opacity-40"
            >
              Deshacer reasignación
            </button>
          )}
        </div>

        {mostrarReasignar && (
          <Modal titulo={sustituido ? 'Cambiar sustitución' : 'Reasignar partido'} onCerrar={cerrarReasignar}>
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
                <PrimaryButton type="button" onClick={confirmarReasignacion} disabled={!entrenadorElegido || reasignando}>
                  {reasignando ? '…' : 'OK'}
                </PrimaryButton>
              </div>
            </div>
          </Modal>
        )}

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
