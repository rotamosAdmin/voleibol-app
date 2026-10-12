'use client'

import { useEffect, useState } from 'react'
import { CircleAlert, Pencil, RefreshCw, Trash2, Trophy } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import EmptyState from '@/components/ui/EmptyState'
import FormField from '@/components/ui/FormField'
import { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import { formatoFecha } from '@/lib/formatoFecha'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import {
  ETIQUETA_ESTADO_SYNC,
  TONO_ESTADO_SYNC,
  esSincronizable,
  mensajeErrorSincronizacion,
  type CatalogoOpcion,
  type CompeticionRow,
  type ProveedorOpcion,
} from '@/lib/temporadas/competicionesDeTemporada'
import { sincronizarCompeticionAction, borrarCompeticion, obtenerClasificacionCompeticionAction } from '../competicionesActions'
import FormularioCompeticion from './FormularioCompeticion'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'

type ModalCompeticionProps = {
  temporadaId: string
  /** Filas de la misma competición (una por equipo del club, `grupoDe`); al menos una. */
  competiciones: CompeticionRow[]
  /** Equipo con el que se abre (la fila pulsada en el listado); por defecto, la primera. */
  inicialId?: string
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  temporadaCerrada: boolean
  onCerrar: () => void
  onSincronizado: () => void
  onBorrado: () => void
}

type EstadoClasificacion = { competicionId: string; filas: FilaClasificacion[] } | { competicionId: string; error: string }

/**
 * Detalle de una competición (issue #359; feature #754 lo pasa al formato
 * de los detalles de partido): cabecera con `Trophy`, nombre, organizador y
 * estado; equipo y última sincronización; el último error en un aviso; las
 * acciones «Sincronizar ahora» (no en manuales), «Editar» (issue #489,
 * deshabilitado si ya hay partidos finalizados) y «Borrar» (issue #490,
 * `Trash2`); y la clasificación con la tabla compacta de Partidos, con
 * escudos y el equipo propio resaltado.
 *
 * Feature #754: una competición con varios equipos del club son varias
 * filas (`competiciones`); con más de una, un selector «Equipo» elige a
 * cuál se aplican las acciones y de cuál se ve la clasificación. La
 * clasificación se pide al abrir (`obtenerClasificacionCompeticionAction`).
 * Editar y Borrar sustituyen esta vista dentro del propio modal, sin apilar
 * otro `Modal`.
 */
export default function ModalCompeticion({
  temporadaId,
  competiciones,
  inicialId,
  equipos,
  proveedores,
  catalogo,
  temporadaCerrada,
  onCerrar,
  onSincronizado,
  onBorrado,
}: ModalCompeticionProps) {
  const [seleccionId, setSeleccionId] = useState(inicialId ?? competiciones[0].id)
  const competicion = competiciones.find((c) => c.id === seleccionId) ?? competiciones[0]
  const [error, setError] = useState<string | null>(null)
  const [sincronizando, setSincronizando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const [clasificacion, setClasificacion] = useState<EstadoClasificacion | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerClasificacionCompeticionAction(competicion.id).then((resultado) => {
      if (!vigente) return
      setClasificacion(resultado.ok ? { competicionId: competicion.id, filas: resultado.filas } : { competicionId: competicion.id, error: resultado.error })
    })
    return () => {
      vigente = false
    }
  }, [competicion.id])

  async function sincronizar() {
    setSincronizando(true)
    setError(null)
    const resultado = await sincronizarCompeticionAction(competicion.id)
    setSincronizando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onSincronizado()
  }

  async function borrar() {
    setBorrando(true)
    setError(null)
    const resultado = await borrarCompeticion(competicion.id)
    setBorrando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onBorrado()
  }

  if (editando) {
    return (
      <Modal titulo="Editar competición" onCerrar={onCerrar} ancho="md">
        <FormularioCompeticion
          temporadaId={temporadaId}
          equipos={equipos}
          proveedores={proveedores}
          catalogo={catalogo}
          competicion={competicion}
          onCreado={onSincronizado}
        />
      </Modal>
    )
  }

  if (confirmandoBorrado) {
    return (
      <Modal titulo="Borrar competición" onCerrar={onCerrar} ancho="md">
        <div className="flex flex-col gap-3">
          <p className="text-sm font-body text-text-secondary">
            Vas a borrar <strong className="text-ink">{etiquetaCompeticion(competicion)}</strong> de{' '}
            <strong className="text-ink">{competicion.equipoNombre}</strong>. Se borrarán también todos sus
            partidos (jugados o no) y su clasificación. Esta acción no se puede deshacer.
          </p>
          {error && <p className="text-sm font-body text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setConfirmandoBorrado(false)} disabled={borrando}>
              Volver
            </SecondaryButton>
            <PrimaryButton type="button" tono="peligro" onClick={borrar} disabled={borrando}>
              {borrando ? 'Borrando…' : 'Borrar competición'}
            </PrimaryButton>
          </div>
        </div>
      </Modal>
    )
  }

  const etiqueta = etiquetaCompeticion(competicion)
  const errorVisible = mensajeErrorSincronizacion(competicion.ultimoError)
  const clasificacionActual = clasificacion?.competicionId === competicion.id ? clasificacion : null

  const cabecera = (
    <div className="mb-4 flex items-start gap-3 pr-8">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-club/10 text-club" aria-hidden="true">
        <Trophy size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-lg font-bold uppercase leading-tight text-ink">{etiqueta}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <StatusBadge label={competicion.proveedorNombre} tono="neutral" />
          <StatusBadge label={ETIQUETA_ESTADO_SYNC[competicion.estadoSync] ?? competicion.estadoSync} tono={TONO_ESTADO_SYNC[competicion.estadoSync] ?? 'neutral'} />
        </div>
      </div>
    </div>
  )

  return (
    <Modal titulo="Detalle de competición" onCerrar={onCerrar} conCerrar ancho="lg" cabecera={cabecera}>
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            {competiciones.length > 1 ? (
              <FormField label="Equipo" htmlFor="detalle-competicion-equipo">
                <select
                  id="detalle-competicion-equipo"
                  value={competicion.id}
                  onChange={(e) => {
                    setSeleccionId(e.target.value)
                    setError(null)
                  }}
                  className="h-11 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
                >
                  {competiciones.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.equipoNombre}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : (
              <>
                <dt className="font-body text-xs text-text-secondary">Equipo</dt>
                <dd className="font-body text-sm font-medium text-ink">{competicion.equipoNombre}</dd>
              </>
            )}
          </div>
          <div className="min-w-0">
            <dt className="font-body text-xs text-text-secondary">Última sincronización</dt>
            <dd className="font-body text-sm font-medium text-ink">
              {competicion.ultimaSincronizacionEn ? formatoFecha(competicion.ultimaSincronizacionEn) : esSincronizable(competicion) ? 'Nunca' : 'No se sincroniza (manual)'}
            </dd>
          </div>
        </dl>

        {errorVisible && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 font-body text-sm text-danger">
            <CircleAlert size={18} className="mt-px shrink-0" aria-hidden="true" />
            <p className="min-w-0">
              <span className="font-semibold">No se pudo sincronizar.</span> {errorVisible}
            </p>
          </div>
        )}

        {!temporadaCerrada && (
          <div className="flex flex-wrap items-center gap-2">
            {esSincronizable(competicion) && (
              <SecondaryButton type="button" onClick={sincronizar} disabled={sincronizando} className="flex w-fit items-center gap-2">
                <RefreshCw size={16} className={sincronizando ? 'animate-spin' : ''} aria-hidden="true" />
                {sincronizando ? 'Sincronizando…' : 'Sincronizar ahora'}
              </SecondaryButton>
            )}
            <SecondaryButton
              type="button"
              onClick={() => setEditando(true)}
              disabled={competicion.tienePartidoFinalizado}
              className="flex w-fit items-center gap-2"
              title={competicion.tienePartidoFinalizado ? 'Ya hay partidos finalizados: solo se puede borrar, no editar.' : undefined}
            >
              <Pencil size={16} aria-hidden="true" />
              Editar
            </SecondaryButton>
            <button
              type="button"
              onClick={() => setConfirmandoBorrado(true)}
              className="flex h-11 w-fit items-center gap-2 rounded-lg border border-line bg-surface px-4 font-body font-medium text-danger transition-colors hover:bg-marfil"
            >
              <Trash2 size={16} aria-hidden="true" />
              Borrar
            </button>
          </div>
        )}
        {competicion.tienePartidoFinalizado && !temporadaCerrada && (
          <p className="text-sm font-body text-text-secondary">Ya hay partidos finalizados bajo esta competición: solo se puede borrar, no editar.</p>
        )}
        {error && <p className="text-sm font-body text-danger">{error}</p>}

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className="font-body text-sm font-semibold text-ink">Clasificación</h3>
          {!clasificacionActual ? (
            <p className="font-body text-sm text-text-secondary">Cargando clasificación…</p>
          ) : 'error' in clasificacionActual ? (
            <p className="font-body text-sm text-danger">{clasificacionActual.error}</p>
          ) : clasificacionActual.filas.length === 0 ? (
            <EmptyState
              compacta
              icono={<Trophy size={32} className="text-club" />}
              titulo="Sin clasificación"
              descripcion="Todavía no hay datos de clasificación para esta competición."
            />
          ) : (
            <TablaClasificacionCompacta filas={clasificacionActual.filas} equipoPropioId={competicion.equipoId} />
          )}
        </div>
      </div>
    </Modal>
  )
}
