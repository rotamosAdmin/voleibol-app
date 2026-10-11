'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trophy, Eye, RefreshCw } from 'lucide-react'
import InfoBlock from '@/components/ui/InfoBlock'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '../competicionesActions'
import FormularioCompeticion from './FormularioCompeticion'
import ModalCompeticion from './ModalCompeticion'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'

export type CompeticionRow = {
  id: string
  equipoId: string
  equipoNombre: string
  proveedorId: string
  proveedorNombre: string
  proveedorCode: string
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  nombre: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — `null` para manual. */
  tipoCompeticion: string | null
  estadoSync: string
  ultimaSincronizacionEn: string | null
  ultimoError: string | null
  /** Issue #489: bloquea la edición (solo permite borrar, #490) si ya hay algún `partidos.estado = 'finalizado'` bajo esta competición. */
  tienePartidoFinalizado: boolean
}

export type ProveedorOpcion = { id: string; nombre: string; code: string; tipo: string }

export type CatalogoOpcion = {
  proveedorId: string
  externalId: string
  temporadaExterna: string
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — `null` si el proveedor no lo distingue. */
  tipoCompeticion: string | null
}

export type ClasificacionRow = {
  competicionId: string
  equipoNombre: string
  equipoId: string | null
  posicion: number | null
  puntos: number | null
  partidosJugados: number | null
  partidosGanados: number | null
  partidosPerdidos: number | null
}

export const ETIQUETA_ESTADO_SYNC: Record<string, string> = {
  pendiente: 'Pendiente',
  sincronizado: 'Sincronizado',
  error: 'Error',
}

export const TONO_ESTADO_SYNC: Record<string, 'neutral' | 'exito' | 'error'> = {
  pendiente: 'neutral',
  sincronizado: 'exito',
  error: 'error',
}

const PROVEEDOR_MANUAL = 'manual'
const TODOS = 'todos'

type CompeticionesDeTemporadaProps = {
  temporadaId: string
  competiciones: CompeticionRow[]
  clasificaciones: ClasificacionRow[]
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  temporadaCerrada: boolean
}

/**
 * Sección "Competiciones" de la ficha de temporada (issue #359, Fase A del
 * análisis #356) — mismo patrón que tenía "Partidos" (issue #346, que la
 * feature #755 llevó al módulo Partidos): `InfoBlock` con alta vía `Modal` +
 * `FilterBar` + `DataTable`.
 * Sin ruta ni entrada de menú propia, sin mockup (la issue no lo pide).
 */
export default function CompeticionesDeTemporada({ temporadaId, competiciones, clasificaciones, equipos, proveedores, catalogo, temporadaCerrada }: CompeticionesDeTemporadaProps) {
  const router = useRouter()
  const [filtros, setFiltros] = useState<Record<string, string>>({ equipo: TODOS, proveedor: TODOS })
  const [modalNuevoAbierto, setModalNuevoAbierto] = useState(false)
  const [competicionSeleccionada, setCompeticionSeleccionada] = useState<CompeticionRow | null>(null)
  const [sincronizandoId, setSincronizandoId] = useState<string | null>(null)
  const [errorSincronizacion, setErrorSincronizacion] = useState<string | null>(null)
  const [sincronizandoTodo, setSincronizandoTodo] = useState(false)
  const [resumenSincronizacionTodo, setResumenSincronizacionTodo] = useState<{ sincronizadas: number; errores: number } | null>(null)

  const hayCompeticionSincronizable = competiciones.some((c) => c.proveedorCode !== PROVEEDOR_MANUAL)

  async function sincronizarTodo() {
    setSincronizandoTodo(true)
    setErrorSincronizacion(null)
    setResumenSincronizacionTodo(null)
    const resultado = await sincronizarTemporadaAction(temporadaId)
    setSincronizandoTodo(false)

    if (!resultado.ok) {
      setErrorSincronizacion(resultado.error)
      return
    }
    setResumenSincronizacionTodo({ sincronizadas: resultado.sincronizadas, errores: resultado.errores })
    router.refresh()
  }

  const competicionesFiltradas = useMemo(
    () =>
      competiciones.filter(
        (c) =>
          (filtros.equipo === TODOS || c.equipoId === filtros.equipo) &&
          (filtros.proveedor === TODOS || c.proveedorId === filtros.proveedor)
      ),
    [competiciones, filtros]
  )

  async function sincronizarFila(competicion: CompeticionRow) {
    setSincronizandoId(competicion.id)
    setErrorSincronizacion(null)
    const resultado = await sincronizarCompeticionAction(competicion.id)
    setSincronizandoId(null)

    if (!resultado.ok) {
      setErrorSincronizacion(resultado.error)
      return
    }
    router.refresh()
  }

  const columnas: DataTableColumna<CompeticionRow>[] = [
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (c) => c.equipoNombre, render: (c) => c.equipoNombre },
    { id: 'proveedor', etiqueta: 'Proveedor', ordenable: true, valorOrden: (c) => c.proveedorNombre, render: (c) => c.proveedorNombre },
    { id: 'competicion', etiqueta: 'Competición', render: (c) => <span className="font-medium text-ink">{etiquetaCompeticion(c)}</span> },
    {
      id: 'estado',
      etiqueta: 'Estado',
      ordenable: true,
      valorOrden: (c) => ETIQUETA_ESTADO_SYNC[c.estadoSync] ?? c.estadoSync,
      render: (c) => <StatusBadge label={ETIQUETA_ESTADO_SYNC[c.estadoSync] ?? c.estadoSync} tono={TONO_ESTADO_SYNC[c.estadoSync] ?? 'neutral'} />,
    },
  ]

  function accionesFila(competicion: CompeticionRow) {
    return (
      <>
        {competicion.proveedorCode !== PROVEEDOR_MANUAL && !temporadaCerrada && (
          <button
            type="button"
            onClick={() => sincronizarFila(competicion)}
            disabled={sincronizandoId === competicion.id || sincronizandoTodo}
            className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club disabled:opacity-50"
            aria-label="Sincronizar ahora"
            title="Sincronizar ahora"
          >
            <RefreshCw size={16} className={sincronizandoId === competicion.id ? 'animate-spin' : ''} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setCompeticionSeleccionada(competicion)}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club"
          aria-label="Ver detalle"
          title="Ver detalle y clasificación"
        >
          <Eye size={16} />
        </button>
      </>
    )
  }

  function tarjetaMovil(competicion: CompeticionRow) {
    const datos: DataCardDato[] = [{ icono: <Trophy size={16} />, etiqueta: 'Proveedor', valor: competicion.proveedorNombre }]

    return (
      <DataCard
        variante="compacta"
        iniciales={competicion.equipoNombre.slice(0, 2).toUpperCase()}
        estadoLabel={ETIQUETA_ESTADO_SYNC[competicion.estadoSync] ?? competicion.estadoSync}
        tono={TONO_ESTADO_SYNC[competicion.estadoSync] ?? 'neutral'}
        nombre={competicion.equipoNombre}
        subtitulo={etiquetaCompeticion(competicion)}
        datos={datos}
        acciones={accionesFila(competicion)}
      />
    )
  }

  const filtrosBarra = [
    { id: 'equipo', etiqueta: 'Equipo', opciones: [{ value: TODOS, label: 'Todos' }, ...equipos.map((e) => ({ value: e.id, label: e.nombre }))] },
    { id: 'proveedor', etiqueta: 'Proveedor', opciones: [{ value: TODOS, label: 'Todos' }, ...proveedores.map((p) => ({ value: p.id, label: p.nombre }))] },
  ]

  return (
    <InfoBlock
      icono={<Trophy size={18} aria-hidden="true" />}
      titulo="Competiciones"
      accion={equipos.length > 0 && !temporadaCerrada ? { label: '+ Nueva competición', onClick: () => setModalNuevoAbierto(true) } : undefined}
    >
      {errorSincronizacion && <p className="text-sm font-body text-danger">{errorSincronizacion}</p>}
      {resumenSincronizacionTodo && (
        <p className={`text-sm font-body ${resumenSincronizacionTodo.errores > 0 ? 'text-danger' : 'text-success'}`}>
          {resumenSincronizacionTodo.sincronizadas} competición(es) actualizada(s)
          {resumenSincronizacionTodo.errores > 0 ? `, ${resumenSincronizacionTodo.errores} con error` : ''}.
        </p>
      )}

      {competiciones.length === 0 ? (
        <EmptyState
          compacta
          icono={<Trophy size={32} className="text-club" />}
          titulo="Sin competiciones"
          descripcion={
            equipos.length === 0
              ? 'Esta temporada todavía no tiene ningún equipo al que enlazar una competición.'
              : 'Todavía no hay ninguna competición enlazada para esta temporada.'
          }
          primario={equipos.length > 0 && !temporadaCerrada ? { label: '+ Nueva competición', onClick: () => setModalNuevoAbierto(true) } : undefined}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {hayCompeticionSincronizable && !temporadaCerrada && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={sincronizarTodo}
                disabled={sincronizandoTodo || sincronizandoId !== null}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 font-body text-sm text-text-secondary hover:bg-marfil disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw size={16} aria-hidden="true" className={sincronizandoTodo ? 'animate-spin' : ''} />
                Actualizar todo
              </button>
            </div>
          )}
          <FilterBar filtros={filtrosBarra} valores={filtros} onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))} resultados={competicionesFiltradas.length} />
          <DataTable
            columnas={columnas}
            filas={competicionesFiltradas}
            claveFila={(c) => c.id}
            accionesPorFila={accionesFila}
            renderMobile={tarjetaMovil}
            estadoVacio={<p className="text-sm font-body text-text-secondary">Ninguna competición coincide con los filtros seleccionados.</p>}
          />
        </div>
      )}

      {modalNuevoAbierto && (
        <Modal titulo="Nueva competición" onCerrar={() => setModalNuevoAbierto(false)}>
          <FormularioCompeticion
            temporadaId={temporadaId}
            equipos={equipos}
            proveedores={proveedores}
            catalogo={catalogo}
            onCreado={() => {
              setModalNuevoAbierto(false)
              router.refresh()
            }}
          />
        </Modal>
      )}

      {competicionSeleccionada && (
        <ModalCompeticion
          temporadaId={temporadaId}
          competicion={competicionSeleccionada}
          clasificacion={clasificaciones.filter((c) => c.competicionId === competicionSeleccionada.id)}
          equipos={equipos}
          proveedores={proveedores}
          catalogo={catalogo}
          temporadaCerrada={temporadaCerrada}
          onCerrar={() => setCompeticionSeleccionada(null)}
          onSincronizado={() => {
            setCompeticionSeleccionada(null)
            router.refresh()
          }}
          onBorrado={() => {
            setCompeticionSeleccionada(null)
            router.refresh()
          }}
        />
      )}
    </InfoBlock>
  )
}
