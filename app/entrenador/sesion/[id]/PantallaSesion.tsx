'use client'

import { useState } from 'react'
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
import ChecklistCierreModal from '@/components/pabellones/ChecklistCierreModal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { finalizarSesion } from './actions'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import ModalSeleccionSesion from './ModalSeleccionSesion'
import type { Entrenador, Sesion } from './modeloSesion'
import { useCancelacionSesion } from './useCancelacionSesion'
import { useContadoresSesion } from './useContadoresSesion'
import { useReasignacionSesion } from './useReasignacionSesion'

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
  const [estado, setEstado] = useState(sesion.estado)
  const [comentario, setComentario] = useState('')
  const [guardando, setGuardando] = useState(false)
  // Feature #450: última actividad del día en un pabellón con checklist de cierre.
  const [mostrarChecklist, setMostrarChecklist] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const finalizada = estado === 'finalizada'
  const cancelada = estado === 'cancelada'
  const bloqueada = finalizada || cancelada

  const contadores = useContadoresSesion(sesion, estado, setEstado, setError)
  const reasignacion = useReasignacionSesion({ sesion, entrenadores, usuarioId, bloqueada, setEstado, setError })
  const cancelacion = useCancelacionSesion({ sesion, huecoLibreInicial, setEstado, setError })
  const { entrenadorRealId, nombreEntrenadorReal } = reasignacion
  const { huecoLibre, conflictoAviso } = cancelacion

  const sustituido = entrenadorRealId !== sesion.entrenador_asignado_id
  const puedeEditar = usuarioId === entrenadorRealId

  async function finalizar() {
    setGuardando(true)
    setError(null)

    const resultado = await finalizarSesion(sesion.id, comentario.trim() || null)

    setGuardando(false)

    if (!resultado.ok) {
      if (resultado.requiereChecklist) setMostrarChecklist(true)
      else setError(resultado.error)
      return
    }

    router.push('/entrenador')
    // refresh-cliente: va con `router.push` al salir de la pantalla: recargar desde la acción volvería a pintar una ficha a la que ya no se accede
    router.refresh()
  }

  function alCerrarConChecklist() {
    setMostrarChecklist(false)
    router.push('/entrenador')
    // refresh-cliente: va con `router.push` al salir de la pantalla: recargar desde la acción volvería a pintar una ficha a la que ya no se accede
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
          motivoCancelacion={cancelada ? etiquetaMotivoCancelacion(cancelacion.motivoCancelacionGuardado) : null}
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
            valor={contadores.balonesRecibidos}
            onDecrementar={() => contadores.cambiarRecibidos(-1)}
            onIncrementar={() => contadores.cambiarRecibidos(1)}
            disabled={bloqueada || !puedeEditar}
            etiquetaDecrementar="Restar balón recibido"
            etiquetaIncrementar="Sumar balón recibido"
          />
          <CounterField
            titulo="Balones perdidos"
            valor={contadores.balonesPerdidos}
            onDecrementar={() => contadores.cambiarPerdidos(-1)}
            onIncrementar={() => contadores.cambiarPerdidos(1)}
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
                onClick: reasignacion.abrirReasignar,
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
              onClick={reasignacion.deshacerReasignacion}
              disabled={bloqueada || reasignacion.reasignando}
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

        {error && !reasignacion.mostrarReasignar && !cancelacion.mostrarCancelar && !cancelacion.mostrarDeshacer && (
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
              onClick={cancelacion.abrirCancelar}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-danger font-body text-sm font-medium text-danger transition-colors hover:bg-danger/5"
            >
              <Trash2 size={18} aria-hidden="true" />
              Cancelar entrenamiento
            </button>
          )}

          {cancelada && puedeCancelar && huecoLibre && (
            <button
              type="button"
              onClick={cancelacion.abrirDeshacer}
              className="font-body text-sm text-club hover:underline"
            >
              Deshacer cancelación
            </button>
          )}
        </div>
        </div>

        {reasignacion.mostrarReasignar && (
          <ModalSeleccionSesion
            titulo={sustituido ? 'Cambiar sustitución' : 'Reasignar entrenamiento'}
            pregunta="¿Quién va a llevar este entrenamiento?"
            placeholder="Selecciona…"
            opciones={entrenadores.filter((en) => en.id !== entrenadorRealId).map((en) => ({ valor: en.id, etiqueta: en.nombre }))}
            valor={reasignacion.entrenadorElegido}
            onCambiar={reasignacion.setEntrenadorElegido}
            error={error}
            confirmando={reasignacion.reasignando}
            onConfirmar={reasignacion.confirmarReasignacion}
            onCerrar={reasignacion.cerrarReasignar}
          />
        )}

        {cancelacion.mostrarCancelar && (
          <ModalSeleccionSesion
            titulo="Cancelar entrenamiento"
            pregunta="¿Por qué se cancela este entrenamiento?"
            placeholder="Motivo…"
            opciones={MOTIVOS_CANCELACION}
            valor={cancelacion.motivoCancelacion}
            onCambiar={cancelacion.setMotivoCancelacion}
            error={error}
            confirmando={cancelacion.cancelando}
            peligro
            onConfirmar={cancelacion.cancelarEntrenamiento}
            onCerrar={cancelacion.cerrarCancelar}
          />
        )}

        {cancelacion.mostrarDeshacer && (
          <ModalSeleccionSesion
            titulo="Deshacer cancelación"
            pregunta="¿Por qué se deshace la cancelación?"
            placeholder="Motivo…"
            opciones={MOTIVOS_DESHACER_CANCELACION}
            valor={cancelacion.motivoDeshacer}
            onCambiar={cancelacion.setMotivoDeshacer}
            error={error}
            confirmando={cancelacion.deshaciendo}
            onConfirmar={cancelacion.deshacerCancelacion}
            onCerrar={cancelacion.cerrarDeshacer}
          />
        )}

        {mostrarChecklist && (
          <ChecklistCierreModal
            objetivo={{
              tipo: 'sesion',
              id: sesion.id,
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