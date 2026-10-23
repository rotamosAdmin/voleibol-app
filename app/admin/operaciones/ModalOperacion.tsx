'use client'

import { useEffect, useState } from 'react'
import { Camera, ArrowRight } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatoFecha } from '@/lib/formatoFecha'
import {
  reasignarOperacion,
  obtenerHistorialOperacion,
  obtenerUrlFotoIncidencia,
  actualizarEstadoIncidencia,
  actualizarEstadoOperacion,
  generarContrasenaTemporalDesdeSolicitud,
  type HistorialResponsableOperacion,
} from './actions'
import ModalContrasenaTemporal from '@/app/admin/personas/ModalContrasenaTemporal'
import { AREAS, SUBTIPOS_INCIDENCIA, type OperacionRow, type ResponsableDisponible } from './OperacionesExplorer'
import { useZonaClub } from '@/components/ProveedorZonaClub'

const SIN_RESPONSABLE = ''

type ModalOperacionProps = {
  operacion: OperacionRow
  responsablesDisponibles: ResponsableDisponible[]
  onCerrar: () => void
  onGuardado: () => void
}

/**
 * Detalle y gestión de una operación (issue #333) — sustituye a
 * `FilaIncidencia` (antigua `/admin/incidencias`, retirada) y a
 * `ModalReasignarOperacion`: un único sitio para ver el detalle (con foto y
 * subtipo si es una incidencia), marcarla resuelta/reabrirla, reasignar
 * responsable/área y consultar su historial de reasignaciones
 * (`historial_operaciones_responsable`).
 */
export default function ModalOperacion({ operacion, responsablesDisponibles, onCerrar, onGuardado }: ModalOperacionProps) {
  const zona = useZonaClub()
  const [area, setArea] = useState(operacion.areaResponsable)
  const [responsableId, setResponsableId] = useState(operacion.responsableId ?? SIN_RESPONSABLE)
  const [guardandoReasignacion, setGuardandoReasignacion] = useState(false)
  const [errorReasignacion, setErrorReasignacion] = useState<string | null>(null)
  const [historial, setHistorial] = useState<HistorialResponsableOperacion[] | null>(null)

  const [cambiandoEstado, setCambiandoEstado] = useState(false)
  const [errorEstado, setErrorEstado] = useState<string | null>(null)
  const [fotoAmpliada, setFotoAmpliada] = useState(false)
  const [generandoContrasena, setGenerandoContrasena] = useState(false)
  // undefined = cargando; null = Storage no la ha podido firmar.
  const [fotoUrl, setFotoUrl] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    obtenerHistorialOperacion(operacion.id).then(setHistorial)
  }, [operacion.id])

  // Bucket privado (techdebt #590): URL firmada de corta duración, pedida
  // solo cuando se va a mostrar.
  useEffect(() => {
    if (operacion.tieneFoto) obtenerUrlFotoIncidencia(operacion.id).then(setFotoUrl)
  }, [operacion.id, operacion.tieneFoto])

  async function guardarReasignacion() {
    setGuardandoReasignacion(true)
    setErrorReasignacion(null)
    const resultado = await reasignarOperacion(operacion.id, area, responsableId || null)
    setGuardandoReasignacion(false)

    if (!resultado.ok) {
      setErrorReasignacion(resultado.error)
      return
    }
    onGuardado()
  }

  async function alternarEstado() {
    setCambiandoEstado(true)
    setErrorEstado(null)
    const nuevoEstado = operacion.estado === 'abierta' ? 'resuelta' : 'abierta'
    // incidencia sigue resolviéndose vía `incidencias.estado` (fuente de
    // escritura real, docs/DATABASE.md); tarea (issue #334), solicitud
    // (issue #335) y alerta (issue #336) resuelven directamente sobre
    // "operaciones".
    const resultado =
      operacion.tipo === 'incidencia'
        ? await actualizarEstadoIncidencia(operacion.id, nuevoEstado)
        : await actualizarEstadoOperacion(operacion.id, nuevoEstado)
    setCambiandoEstado(false)

    if (!resultado.ok) {
      setErrorEstado(resultado.error)
      return
    }
    // Cierra (en vez de solo actualizar el estado local, como hacía
    // FilaIncidencia inline): `operacion` es una copia local pasada por prop
    // y, sin cerrar, quedaría desincronizada de la tabla recargada.
    onGuardado()
  }

  const subtipo = operacion.tipo === 'incidencia' && operacion.incidenciaSubtipo ? SUBTIPOS_INCIDENCIA[operacion.incidenciaSubtipo] ?? operacion.incidenciaSubtipo : null

  // Sustituye al detalle en vez de apilar un segundo modal encima: Cancelar
  // vuelve al detalle; tras generarla, cerrar refresca la bandeja (la
  // solicitud ya está resuelta).
  if (generandoContrasena) {
    return (
      <ModalContrasenaTemporal
        nombre={operacion.contexto}
        generar={() => generarContrasenaTemporalDesdeSolicitud(operacion.id)}
        onCerrar={() => setGenerandoContrasena(false)}
        onGenerada={onGuardado}
      />
    )
  }

  return (
    <Modal titulo="Gestionar operación" onCerrar={onCerrar} conCerrar>
      <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={operacion.estado === 'abierta' ? 'Abierta' : 'Resuelta'} tono={operacion.estado === 'abierta' ? 'advertencia' : 'exito'} />
          {subtipo && <StatusBadge label={subtipo} tono="neutral" />}
        </div>

        <div>
          <p className="text-sm font-body text-ink">{operacion.descripcion || '—'}</p>
          <p className="mt-0.5 text-xs font-body text-text-secondary">{operacion.contexto}</p>
        </div>

        {fotoUrl && (
          <button
            type="button"
            onClick={() => setFotoAmpliada(true)}
            className="w-fit rounded-lg border border-line p-0"
            aria-label="Ver foto en grande"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={fotoUrl} alt="Foto de la operación" className="h-16 w-16 rounded-lg object-cover" />
          </button>
        )}
        {operacion.tieneFoto && fotoUrl === null && (
          <p className="text-xs font-body text-text-secondary">No se ha podido cargar la foto.</p>
        )}
        {operacion.fotoError && (
          <p className="flex items-center gap-1.5 rounded-md bg-competicion/20 px-2 py-1 text-xs font-body text-ink">
            <Camera size={14} className="shrink-0" aria-hidden="true" />
            Quiso adjuntar una foto pero no llegó: {operacion.fotoError}
          </p>
        )}

        {operacion.estado === 'resuelta' && operacion.resueltaEn && (
          <p className="text-xs font-body text-text-secondary">
            Resuelta el {formatoFecha(operacion.resueltaEn, zona)}{operacion.resueltaPorNombre ? ` por ${operacion.resueltaPorNombre}` : ''}
          </p>
        )}

        {/* Feature #646: cuenta sin email — el club genera una contraseña
            temporal y se la hace llegar; al generarla, la solicitud queda
            resuelta. */}
        {operacion.contrasenaTemporalDisponible && (
          <div className="border-t border-line pt-3">
            <PrimaryButton type="button" onClick={() => setGenerandoContrasena(true)} className="w-full">
              Generar contraseña temporal
            </PrimaryButton>
          </div>
        )}

        {/* Resolver: los cuatro tipos ya se resuelven — incidencia sobre
            `incidencias.estado` (propagado por trigger), el resto
            directamente sobre `operaciones` vía actualizarEstadoOperacion(). */}
        {(operacion.tipo === 'incidencia' || operacion.tipo === 'tarea' || operacion.tipo === 'solicitud' || operacion.tipo === 'alerta') && (
          <div className="border-t border-line pt-3">
            <SecondaryButton type="button" onClick={alternarEstado} disabled={cambiandoEstado} className="w-full">
              {operacion.estado === 'abierta' ? 'Marcar resuelta' : 'Reabrir'}
            </SecondaryButton>
            {errorEstado && <p className="mt-1 text-xs font-body text-danger">{errorEstado}</p>}
          </div>
        )}

        <div className="flex flex-col gap-4 border-t border-line pt-3">
          <FormField label="Área responsable" htmlFor="area-operacion">
            <select
              id="area-operacion"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Responsable" htmlFor="responsable-operacion">
            <select
              id="responsable-operacion"
              value={responsableId}
              onChange={(e) => setResponsableId(e.target.value)}
              className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value={SIN_RESPONSABLE}>Sin asignar</option>
              {responsablesDisponibles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </FormField>

          {errorReasignacion && <p className="text-sm font-body text-danger">{errorReasignacion}</p>}

          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={onCerrar} disabled={guardandoReasignacion}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="button" onClick={guardarReasignacion} disabled={guardandoReasignacion}>
              Guardar
            </PrimaryButton>
          </div>
        </div>

        <div className="border-t border-line pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">Historial de reasignaciones</p>
          {historial === null && <p className="text-xs text-text-secondary">Cargando…</p>}
          {historial?.length === 0 && <EmptyState sinMarco compacta icono={<ArrowRight size={24} className="text-club" aria-hidden="true" />} titulo="Sin reasignaciones previas" descripcion="Esta operación no se ha reasignado." />}
          {historial && historial.length > 0 && (
            <ul className="flex flex-col gap-2">
              {historial.map((h) => (
                <li key={h.id} className="text-xs text-text-secondary">
                  <p>
                    {h.areaAnterior ?? '—'} → <span className="font-medium text-ink">{h.areaNueva ?? '—'}</span>
                    {' · '}
                    {h.responsableAnteriorNombre ?? 'Sin asignar'} → <span className="font-medium text-ink">{h.responsableNuevoNombre ?? 'Sin asignar'}</span>
                  </p>
                  <p>
                    Por {h.cambiadoPorNombre ?? '—'} · {formatoFecha(h.fechaHora, zona)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {fotoAmpliada && fotoUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/70 p-6"
          onClick={() => setFotoAmpliada(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={fotoUrl}
            alt="Foto de la operación ampliada"
            className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </Modal>
  )
}
