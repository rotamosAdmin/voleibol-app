'use client'

import { useState } from 'react'
import { Pencil, RefreshCw } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import SecondaryButton from '@/components/ui/SecondaryButton'
import EmptyState from '@/components/ui/EmptyState'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { formatoFecha } from '@/lib/formatoFecha'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { sincronizarCompeticionAction } from '../competicionesActions'
import FormularioCompeticion from './FormularioCompeticion'
import type { CompeticionRow, ClasificacionRow, ProveedorOpcion, CatalogoOpcion } from './CompeticionesDeTemporada'
import { ETIQUETA_ESTADO_SYNC, TONO_ESTADO_SYNC } from './CompeticionesDeTemporada'
import type { EquipoOpcion } from './PartidosDeTemporada'

type ModalCompeticionProps = {
  competicion: CompeticionRow
  clasificacion: ClasificacionRow[]
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  temporadaCerrada: boolean
  onCerrar: () => void
  onSincronizado: () => void
}

/**
 * Detalle de una competición (issue #359): datos de enlace, estado/último
 * error de sincronización y su tabla de Clasificación — mismo criterio que
 * `ModalPartido` (un único sitio para ver+actuar), pero de solo lectura salvo
 * "Sincronizar ahora" (oculto para proveedor manual) y, desde la issue #489,
 * "Editar" (deshabilitado + aviso si ya hay algún partido finalizado bajo
 * esta competición — en ese caso solo se puede borrar, issue #490). Editar
 * sustituye esta vista de detalle por `FormularioCompeticion` en modo
 * edición dentro del propio modal, sin necesidad de una entrada aparte por
 * fila en `CompeticionesDeTemporada` — mismo único punto de entrada que ya
 * tenía esta pantalla.
 */
export default function ModalCompeticion({ competicion, clasificacion, equipos, proveedores, catalogo, temporadaCerrada, onCerrar, onSincronizado }: ModalCompeticionProps) {
  const [error, setError] = useState<string | null>(null)
  const [sincronizando, setSincronizando] = useState(false)
  const [editando, setEditando] = useState(false)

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

  if (editando) {
    return (
      <Modal titulo="Editar competición" onCerrar={onCerrar}>
        <FormularioCompeticion equipos={equipos} proveedores={proveedores} catalogo={catalogo} competicion={competicion} onCreado={onSincronizado} />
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
