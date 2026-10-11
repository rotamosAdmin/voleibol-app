'use client'

import { useState } from 'react'
import { Pencil, RefreshCw, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import SecondaryButton from '@/components/ui/SecondaryButton'
import EmptyState from '@/components/ui/EmptyState'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { formatoFecha } from '@/lib/formatoFecha'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { sincronizarCompeticionAction, borrarCompeticion } from '../competicionesActions'
import FormularioCompeticion from './FormularioCompeticion'
import type { CompeticionRow, ClasificacionRow, ProveedorOpcion, CatalogoOpcion } from './CompeticionesDeTemporada'
import { ETIQUETA_ESTADO_SYNC, TONO_ESTADO_SYNC } from './CompeticionesDeTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'

type ModalCompeticionProps = {
  temporadaId: string
  competicion: CompeticionRow
  clasificacion: ClasificacionRow[]
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  temporadaCerrada: boolean
  onCerrar: () => void
  onSincronizado: () => void
  onBorrado: () => void
}

/**
 * Detalle de una competición (issue #359): datos de enlace, estado/último
 * error de sincronización y su tabla de Clasificación — mismo criterio que
 * `ModalPartido` (un único sitio para ver+actuar), pero de solo lectura salvo
 * "Sincronizar ahora" (oculto para proveedor manual), "Editar" (issue #489,
 * deshabilitado + aviso si ya hay algún partido finalizado bajo esta
 * competición — en ese caso solo se puede borrar) y "Borrar" (issue #490,
 * `Trash2`, docs/DESIGN.md). Editar sustituye esta vista de detalle por
 * `FormularioCompeticion` en modo edición y Borrar por un aviso de
 * confirmación — mismo patrón de swap dentro del propio modal, sin necesidad
 * de una entrada aparte por fila en `CompeticionesDeTemporada` ni de apilar
 * un segundo `Modal` (mismo criterio de confirmación explícita que
 * `ModalCerrarTemporada`/`BotonCancelarCuadrante`).
 */
export default function ModalCompeticion({ temporadaId, competicion, clasificacion, equipos, proveedores, catalogo, temporadaCerrada, onCerrar, onSincronizado, onBorrado }: ModalCompeticionProps) {
  const [error, setError] = useState<string | null>(null)
  const [sincronizando, setSincronizando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false)
  const [borrando, setBorrando] = useState(false)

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
      <Modal titulo="Editar competición" onCerrar={onCerrar}>
        <FormularioCompeticion temporadaId={temporadaId} equipos={equipos} proveedores={proveedores} catalogo={catalogo} competicion={competicion} onCreado={onSincronizado} />
      </Modal>
    )
  }

  if (confirmandoBorrado) {
    return (
      <Modal titulo="Borrar competición" onCerrar={onCerrar}>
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
            <button
              type="button"
              onClick={borrar}
              disabled={borrando}
              className="h-11 rounded-lg bg-danger px-4 font-medium font-body text-white transition-colors hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {borrando ? 'Borrando…' : 'Borrar competición'}
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  const columnas: DataTableColumna<ClasificacionRow>[] = [
    { id: 'posicion', etiqueta: '#', render: (c) => c.posicion ?? '—' },
    { id: 'equipo', etiqueta: 'Equipo', render: (c) => <span className="font-medium text-ink">{c.equipoNombre}</span> },
    { id: 'puntos', etiqueta: 'Puntos', render: (c) => c.puntos ?? '—' },
    { id: 'pj', etiqueta: 'PJ', render: (c) => c.partidosJugados ?? '—' },
    { id: 'pg', etiqueta: 'PG', render: (c) => c.partidosGanados ?? '—' },
    { id: 'pp', etiqueta: 'PP', render: (c) => c.partidosPerdidos ?? '—' },
  ]

  return (
    <Modal titulo="Detalle de competición" onCerrar={onCerrar}>
      <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="flex flex-col gap-1 border-b border-line pb-4">
          <p className="font-display text-base font-bold uppercase text-ink">{competicion.equipoNombre}</p>
          <p className="font-body text-sm text-text-secondary">{etiquetaCompeticion(competicion)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge label={ETIQUETA_ESTADO_SYNC[competicion.estadoSync] ?? competicion.estadoSync} tono={TONO_ESTADO_SYNC[competicion.estadoSync] ?? 'neutral'} />
            <span className="font-body text-xs text-text-secondary">Proveedor: {competicion.proveedorNombre}</span>
            {competicion.ultimaSincronizacionEn && (
              <span className="font-body text-xs text-text-secondary">Última sincronización: {formatoFecha(competicion.ultimaSincronizacionEn)}</span>
            )}
          </div>
          {competicion.ultimoError && <p className="mt-1 text-sm font-body text-danger">{competicion.ultimoError}</p>}

          {!temporadaCerrada && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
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
              {competicion.proveedorCode !== 'manual' && (
                <SecondaryButton type="button" onClick={sincronizar} disabled={sincronizando} className="flex w-fit items-center gap-2">
                  <RefreshCw size={16} className={sincronizando ? 'animate-spin' : ''} aria-hidden="true" />
                  {sincronizando ? 'Sincronizando…' : 'Sincronizar ahora'}
                </SecondaryButton>
              )}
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
          {competicion.tienePartidoFinalizado && (
            <p className="mt-1 text-sm font-body text-text-secondary">
              Ya hay partidos finalizados bajo esta competición: solo se puede borrar, no editar.
            </p>
          )}
          {error && <p className="text-sm font-body text-danger">{error}</p>}
        </div>

        <div>
          <h3 className="mb-2 font-display text-sm font-bold uppercase text-ink">Clasificación</h3>
          {clasificacion.length === 0 ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin clasificación"
              descripcion="Todavía no hay datos de clasificación para esta competición."
            />
          ) : (
            <DataTable
              columnas={columnas}
              filas={clasificacion}
              claveFila={(c) => `${c.competicionId}-${c.equipoNombre}`}
              estadoVacio={<p className="text-sm font-body text-text-secondary">Sin clasificación.</p>}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
