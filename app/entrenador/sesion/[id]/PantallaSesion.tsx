'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, TriangleAlert, Trash2, Square } from 'lucide-react'
import { MOTIVOS_CANCELACION, etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { MOTIVOS_DESHACER_CANCELACION } from '@/lib/motivosDeshacerCancelacion'
import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'
import TrainingSessionHeader from '@/components/ui/TrainingSessionHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import ActionRow from '@/components/ui/ActionRow'
import CounterField from '@/components/ui/CounterField'
import Modal from '@/components/ui/Modal'
import ChecklistCierreModal from '@/components/pabellones/ChecklistCierreModal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  actualizarBalonesRecibidos,
  actualizarBalonesPerdidos,
  reasignarSesion,
  cancelarEntrenamientoSesion,
  deshacerCancelacionSesion,
  finalizarSesion,
  type ResultadoSesion,
} from './actions'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Entrenador = { id: string; nombre: string }

type Sesion = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_recibidos: number | null
  balones_perdidos: number
  estado: string
  tipo_balon: string
  motivo_cancelacion: string | null
  entrenador_asignado_id: string | null
  entrenador_real_id: string | null
  horario_planificado_id: string | null
  // Issue #261: id de la sesión de la otra pista de un entrenamiento
  // fusionado (issue #259), o null si no está fusionado — cancelar,
  // deshacer, finalizar y reasignar se aplican a las dos sesiones a la vez.
  sesion_pareja_id: string | null
  nota_horario_real: string | null
  conflicto_aviso: string | null
  comentario_cierre_automatico: string | null
  equipos: { nombre: string; tipo_liga: string | null } | null
  canchas: { nombre: string; pabellones: { nombre: string; direccion?: string | null } | null } | null
  entrenador_real: { nombre: string } | null
  entrenador_asignado: { nombre: string } | null
}

const BADGE_ESTADO: Record<string, { texto: string; tono: 'exito' | 'advertencia' | 'error' | 'neutral' }> = {
  pendiente: { texto: 'Pendiente', tono: 'advertencia' },
  en_curso: { texto: 'En curso', tono: 'exito' },
  finalizada: { texto: 'Finalizado', tono: 'neutral' },
  cancelada: { texto: 'Cancelado', tono: 'error' },
}

export default function PantallaSesion({
  sesion, entrenadores, usuarioId, puedeCancelar, huecoLibre: huecoLibreInicial,
}: {
  sesion: Sesion
  entrenadores: Entrenador[]
  usuarioId: string
  puedeCancelar: boolean
  huecoLibre: boolean
}) {
  const zona = useZonaClub()
  const [balonesRecibidos, setBalonesRecibidos] = useState(sesion.balones_recibidos ?? 0)
  const [balonesPerdidos, setBalonesPerdidos] = useState(sesion.balones_perdidos)
  const [estado, setEstado] = useState(sesion.estado)
  const [comentario, setComentario] = useState('')
  // Prop calculada por el servidor solo en la carga inicial de la página:
  // si se cancela desde aquí mismo, hay que reflejarlo en el momento (en
  // ese instante nadie más ha podido ocupar el hueco todavía) sin esperar a
  // una recarga completa.
  const [huecoLibre, setHuecoLibre] = useState(huecoLibreInicial)
  const [guardando, setGuardando] = useState(false)
  // Feature #450: última actividad del día en un pabellón con checklist de cierre.
  const [mostrarChecklist, setMostrarChecklist] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  // --- Reasignación ---
  const [mostrarReasignar, setMostrarReasignar] = useState(false)
  const [entrenadorRealId, setEntrenadorRealId] = useState(sesion.entrenador_real_id)
  const [nombreEntrenadorReal, setNombreEntrenadorReal] = useState(sesion.entrenador_real?.nombre ?? null)
  const [entrenadorElegido, setEntrenadorElegido] = useState('')
  const [reasignando, setReasignando] = useState(false)

  // --- Cancelar ---
  const [cancelando, setCancelando] = useState(false)
  const [conflictoAviso, setConflictoAviso] = useState(sesion.conflicto_aviso)
  const [mostrarCancelar, setMostrarCancelar] = useState(false)
  const [motivoCancelacion, setMotivoCancelacion] = useState('')
  const [deshaciendo, setDeshaciendo] = useState(false)
  const [mostrarDeshacer, setMostrarDeshacer] = useState(false)
  const [motivoDeshacer, setMotivoDeshacer] = useState('')
  // Motivo YA GUARDADO a mostrar mientras la sesión está cancelada — viene
  // de la prop en la carga inicial, pero hay que reflejar el que se acaba
  // de elegir al cancelar desde esta misma pantalla sin esperar a un
  // router.refresh() (mismo problema que huecoLibre, ver issue #4).
  const [motivoCancelacionGuardado, setMotivoCancelacionGuardado] = useState(sesion.motivo_cancelacion)

  const finalizada = estado === 'finalizada'
  const cancelada = estado === 'cancelada'
  const bloqueada = finalizada || cancelada
  const sustituido = entrenadorRealId !== sesion.entrenador_asignado_id
  const puedeEditar = usuarioId === entrenadorRealId

  // Bugfix #887: el contador cambia al pulsar, antes de guardar. Si el
  // guardado falla, vuelve al último valor guardado. Solo decide la respuesta
  // de la última pulsación: una anterior ya no refleja lo que hay en pantalla.
  const recibidosGuardados = useRef(sesion.balones_recibidos ?? 0)
  const perdidosGuardados = useRef(sesion.balones_perdidos)
  const ultimaPulsacion = useRef(0)

  function guardarContador(
    nuevo: number,
    guardados: { current: number },
    mostrar: (valor: number) => void,
    guardar: (valor: number, marcarEnCurso: boolean) => Promise<ResultadoSesion>
  ) {
    mostrar(nuevo)
    const marcarEnCurso = estado === 'pendiente'
    const pulsacion = ++ultimaPulsacion.current

    guardar(nuevo, marcarEnCurso).then((resultado) => {
      if (resultado.ok) {
        guardados.current = nuevo
        if (marcarEnCurso) setEstado('en_curso')
      }
      if (pulsacion !== ultimaPulsacion.current) return
      if (!resultado.ok) {
        mostrar(guardados.current)
        setError(resultado.error)
        return
      }
      setError(null)
    })
  }

  function cambiarRecibidos(delta: number) {
    guardarContador(Math.max(0, balonesRecibidos + delta), recibidosGuardados, setBalonesRecibidos, (valor, marcarEnCurso) =>
      actualizarBalonesRecibidos(sesion.id, valor, marcarEnCurso)
    )
  }

  function cambiarPerdidos(delta: number) {
    guardarContador(Math.max(0, balonesPerdidos + delta), perdidosGuardados, setBalonesPerdidos, (valor, marcarEnCurso) =>
      actualizarBalonesPerdidos(sesion.id, valor, marcarEnCurso)
    )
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

    const resultado = await reasignarSesion(sesion.id, entrenadorElegido, sesion.sesion_pareja_id)

    const nombre = entrenadores.find((en) => en.id === entrenadorElegido)?.nombre ?? null

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id || usuarioId === entrenadorElegido
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEntrenadorRealId(entrenadorElegido)
    setNombreEntrenadorReal(nombre)
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    if (!bloqueada) setEstado('pendiente')
  }

  async function deshacerReasignacion() {
    setReasignando(true)
    setError(null)

    const resultado = await reasignarSesion(sesion.id, sesion.entrenador_asignado_id, sesion.sesion_pareja_id)

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEntrenadorRealId(sesion.entrenador_asignado_id)
    setNombreEntrenadorReal(null)
    if (!bloqueada) setEstado('pendiente')
  }

  function cerrarCancelar() {
    setMostrarCancelar(false)
    setMotivoCancelacion('')
    setError(null)
  }

  async function cancelarEntrenamiento() {
    if (!motivoCancelacion) return
    setCancelando(true)
    setError(null)

    const resultado = await cancelarEntrenamientoSesion(sesion.id, motivoCancelacion, {
      equipoNombre: sesion.equipos?.nombre ?? '—',
      pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
      canchaNombre: sesion.canchas?.nombre ?? null,
      fechaHora: sesion.fecha_hora,
      duracionMinutos: sesion.duracion_minutos ?? null,
    }, sesion.sesion_pareja_id)

    setCancelando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEstado('cancelada')
    setConflictoAviso(null)
    setMostrarCancelar(false)
    setMotivoCancelacion('')
    setHuecoLibre(true)
    setMotivoCancelacionGuardado(motivoCancelacion)
  }

  function cerrarDeshacer() {
    setMostrarDeshacer(false)
    setMotivoDeshacer('')
    setError(null)
  }

  async function deshacerCancelacion() {
    if (!motivoDeshacer) return
    setDeshaciendo(true)
    setError(null)

    const resultado = await deshacerCancelacionSesion(sesion.id, motivoDeshacer, {
      equipoNombre: sesion.equipos?.nombre ?? '—',
      pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
      canchaNombre: sesion.canchas?.nombre ?? null,
      fechaHora: sesion.fecha_hora,
      duracionMinutos: sesion.duracion_minutos ?? null,
    }, sesion.sesion_pareja_id)

    setDeshaciendo(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEstado('pendiente')
    setMostrarDeshacer(false)
    setMotivoDeshacer('')
    setMotivoCancelacionGuardado(null)
    router.refresh()
  }

  async function finalizar() {
    setGuardando(true)
    setError(null)

    const resultado = await finalizarSesion(sesion.id, comentario.trim() || null, sesion.sesion_pareja_id)

    setGuardando(false)

    if (!resultado.ok) {
      if (resultado.requiereChecklist) setMostrarChecklist(true)
      else setError(resultado.error)
      return
    }

    router.push('/entrenador')
    router.refresh()
  }

  function alCerrarConChecklist() {
    setMostrarChecklist(false)
    router.push('/entrenador')
    router.refresh()
  }

  const hora = horaEnZona(sesion.fecha_hora, zona)

  const badge = BADGE_ESTADO[estado] ?? { texto: estado, tono: 'neutral' as const }

  const entrenadorEtiqueta = sustituido && nombreEntrenadorReal
    ? `Sustituido por: ${nombreEntrenadorReal}`
    : `Entrenador principal: ${sesion.entrenador_asignado?.nombre ?? '—'}`

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/entrenador"
          className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Volver al inicio
        </Link>

        <div className="rounded-lg border border-line bg-surface p-6">
        {/* 2. Cabecera de la sesión */}
        <TrainingSessionHeader
          fechaEtiqueta={`Hoy, ${hora}`}
          equipoNombre={sesion.equipos?.nombre ?? '—'}
          pabellonNombre={sesion.canchas?.pabellones?.nombre ?? null}
          canchaNombre={sesion.canchas?.nombre ?? null}
          entrenadorEtiqueta={entrenadorEtiqueta}
          estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
          cancelada={cancelada}
          motivoCancelacion={cancelada ? etiquetaMotivoCancelacion(motivoCancelacionGuardado) : null}
          enlaceComoLlegar={enlaceComoLlegar(sesion.canchas?.pabellones?.direccion ?? null, sesion.canchas?.pabellones?.nombre ?? null)}
        />

        {(finalizada && sesion.comentario_cierre_automatico) ||
        conflictoAviso ||
        (cancelada && !huecoLibre) ||
        (!puedeEditar && !bloqueada) ? (
          <div className="mt-3 flex flex-col gap-2">
            {finalizada && sesion.comentario_cierre_automatico && (
              <p className="rounded-lg border border-line bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
                {sesion.comentario_cierre_automatico}
              </p>
            )}
            {conflictoAviso && (
              <p className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 font-body text-xs text-danger">
                {conflictoAviso}
              </p>
            )}
            {cancelada && !huecoLibre && (
              <p className="rounded-lg border border-line bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
                Otro entrenador ya ha ocupado este hueco.
              </p>
            )}
            {!puedeEditar && !bloqueada && (
              <p className="rounded-lg border border-line bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
                Este entrenamiento lo lleva ahora {nombreEntrenadorReal ?? 'otra persona'}, así que no puedes
                modificar los balones. Si necesitas hacerlo, reasígnatelo primero con el botón de abajo.
              </p>
            )}
          </div>
        ) : null}

        {/* 3. Contadores de balones */}
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          <CounterField
            titulo="Balones recibidos"
            valor={balonesRecibidos}
            onDecrementar={() => cambiarRecibidos(-1)}
            onIncrementar={() => cambiarRecibidos(1)}
            disabled={bloqueada || !puedeEditar}
            etiquetaDecrementar="Restar balón recibido"
            etiquetaIncrementar="Sumar balón recibido"
          />
          <CounterField
            titulo="Balones perdidos"
            valor={balonesPerdidos}
            onDecrementar={() => cambiarPerdidos(-1)}
            onIncrementar={() => cambiarPerdidos(1)}
            disabled={bloqueada || !puedeEditar}
            etiquetaDecrementar="Restar balón perdido"
            etiquetaIncrementar="Sumar balón perdido"
          />
        </div>

        {/* 4. Acciones secundarias */}
        <div className="mt-6">
          <ActionRow
            acciones={[
              {
                icono: ArrowRight,
                etiqueta: 'Reasignar',
                descripcion: 'Cambiar entrenador',
                tono: 'club',
                onClick: () => setMostrarReasignar(true),
                disabled: bloqueada,
              },
              {
                icono: TriangleAlert,
                etiqueta: 'Incidencia',
                descripcion: 'Reportar problema',
                tono: 'info',
                href: `/entrenador/incidencia/nueva?sesionId=${sesion.id}`,
              },
            ]}
          />
          {sustituido && (
            <button
              type="button"
              onClick={deshacerReasignacion}
              disabled={bloqueada || reasignando}
              className="mt-2 font-body text-xs text-text-secondary hover:underline disabled:opacity-40"
            >
              Deshacer reasignación
            </button>
          )}
        </div>

        {/* 5. Separador */}
        <hr className="my-6 border-t border-line" />

        {/* 6. Comentarios */}
        <div className="flex flex-col gap-2">
          <label htmlFor="comentario" className="font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">
            Comentarios (opcional)
          </label>
          <textarea
            id="comentario"
            value={comentario}
            onChange={(e) => setComentario(e.target.value.slice(0, 250))}
            disabled={bloqueada || !puedeEditar}
            maxLength={250}
            rows={3}
            placeholder="Añadir un comentario sobre el entrenamiento…"
            className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 font-body text-sm text-ink placeholder:text-text-secondary focus:border-club focus:outline-none disabled:opacity-50"
          />
          <p className="self-end font-body text-xs text-text-secondary">{comentario.length}/250</p>
        </div>

        {/* 7. Separador */}
        <hr className="my-6 border-t border-line" />

        {error && !mostrarReasignar && !mostrarCancelar && !mostrarDeshacer && (
          <p className="mb-3 font-body text-sm text-danger">{error}</p>
        )}

        {/* 8. Acciones principales */}
        <div className="flex flex-col gap-3">
          <PrimaryButton
            type="button"
            onClick={finalizar}
            disabled={bloqueada || guardando || !puedeEditar}
            className="flex w-full items-center justify-center gap-2"
          >
            <Square size={18} className="fill-current" aria-hidden="true" />
            {cancelada
              ? 'Entrenamiento cancelado'
              : finalizada
              ? 'Entrenamiento finalizado'
              : guardando
              ? 'Guardando…'
              : 'Finalizar entrenamiento'}
          </PrimaryButton>

          {puedeCancelar && !finalizada && !cancelada && (
            <button
              type="button"
              onClick={() => setMostrarCancelar(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-danger font-body text-sm font-medium text-danger transition-colors hover:bg-danger/5"
            >
              <Trash2 size={18} aria-hidden="true" />
              Cancelar entrenamiento
            </button>
          )}

          {cancelada && puedeCancelar && huecoLibre && (
            <button
              type="button"
              onClick={() => setMostrarDeshacer(true)}
              className="font-body text-sm text-club hover:underline"
            >
              Deshacer cancelación
            </button>
          )}
        </div>
        </div>

        {mostrarReasignar && (
          <Modal titulo={sustituido ? 'Cambiar sustitución' : 'Reasignar entrenamiento'} onCerrar={cerrarReasignar} conCerrar>
            <div className="flex flex-col gap-3">
              <p className="font-body text-sm text-text-secondary">¿Quién va a llevar este entrenamiento?</p>
              <select
                value={entrenadorElegido}
                onChange={(e) => setEntrenadorElegido(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
              >
                <option value="">Selecciona…</option>
                {entrenadores
                  .filter((en) => en.id !== entrenadorRealId)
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

        {mostrarCancelar && (
          <Modal titulo="Cancelar entrenamiento" onCerrar={cerrarCancelar} conCerrar>
            <div className="flex flex-col gap-3">
              <p className="font-body text-sm text-text-secondary">¿Por qué se cancela este entrenamiento?</p>
              <select
                value={motivoCancelacion}
                onChange={(e) => setMotivoCancelacion(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
              >
                <option value="">Motivo…</option>
                {MOTIVOS_CANCELACION.map((m) => (
                  <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
                ))}
              </select>
              {error && <p className="font-body text-sm text-danger">{error}</p>}
              <div className="flex justify-end gap-2">
                <SecondaryButton type="button" onClick={cerrarCancelar}>Volver</SecondaryButton>
                <button
                  type="button"
                  onClick={cancelarEntrenamiento}
                  disabled={!motivoCancelacion || cancelando}
                  className="h-11 rounded-lg bg-danger px-4 font-body font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cancelando ? '…' : 'OK'}
                </button>
              </div>
            </div>
          </Modal>
        )}

        {mostrarDeshacer && (
          <Modal titulo="Deshacer cancelación" onCerrar={cerrarDeshacer} conCerrar>
            <div className="flex flex-col gap-3">
              <p className="font-body text-sm text-text-secondary">¿Por qué se deshace la cancelación?</p>
              <select
                value={motivoDeshacer}
                onChange={(e) => setMotivoDeshacer(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
              >
                <option value="">Motivo…</option>
                {MOTIVOS_DESHACER_CANCELACION.map((m) => (
                  <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
                ))}
              </select>
              {error && <p className="font-body text-sm text-danger">{error}</p>}
              <div className="flex justify-end gap-2">
                <SecondaryButton type="button" onClick={cerrarDeshacer}>Volver</SecondaryButton>
                <PrimaryButton type="button" onClick={deshacerCancelacion} disabled={!motivoDeshacer || deshaciendo}>
                  {deshaciendo ? '…' : 'OK'}
                </PrimaryButton>
              </div>
            </div>
          </Modal>
        )}

        {mostrarChecklist && (
          <ChecklistCierreModal
            objetivo={{
              tipo: 'sesion',
              id: sesion.id,
              sesionParejaId: sesion.sesion_pareja_id,
              comentario: comentario.trim() || null,
            }}
            onCerrar={() => setMostrarChecklist(false)}
            onCompletado={alCerrarConChecklist}
            onReasignado={alCerrarConChecklist}
          />
        )}
      </div>
    </div>
  )
}
