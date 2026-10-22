'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, RefreshCw, Trash2, Trophy, Users } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { fechaFinLegible } from '@/lib/competiciones/reglasCompeticion'
import {
  ESTADOS_SYNC,
  ETIQUETA_ESTADO_SYNC,
  TONO_ESTADO_SYNC,
  esSincronizable,
  filtrarCompeticiones,
  grupoDe,
  mensajeErrorSincronizacion,
  textoSincronizacionTemporada,
  type CatalogoOpcion,
  type CompeticionRow,
  type FiltrosCompeticiones,
  type ProveedorOpcion,
} from '@/lib/temporadas/competicionesDeTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '../../competicionesSincronizacionActions'
import FormularioCompeticion from '../FormularioCompeticion'
import ModalCompeticion from '../ModalCompeticion'

type FiltrosBarra = Omit<FiltrosCompeticiones, 'busqueda'>

type Aviso = { tono: 'exito' | 'error'; texto: string }

/**
 * Listado completo de competiciones de una temporada (feature #754, sin
 * mockup propio): mismo patrón que `EquiposExplorer` — «‹ temporada»,
 * `AdminPageHeader` (buscador + «Nueva competición»), `FilterBar` (equipo,
 * organizador, estado; arrancan de la URL) y `DataTable` con `DataCard` en
 * móvil. Sustituye a la sección `CompeticionesDeTemporada` (issue #359) con
 * sus mismas acciones: «Actualizar todo» (la temporada entera, #494),
 * «Sincronizar ahora» por fila (`RefreshCw`) y el detalle (`ChevronRight`
 * → `ModalCompeticion`). En una temporada cerrada, solo consulta.
 *
 * Feature #764: `Trash2` por fila (misma confirmación que el detalle, como
 * en Equipos) y «Terminada» en el estado de las competiciones con la fecha
 * de fin pasada, que ya no se sincronizan.
 */
export default function CompeticionesExplorer({
  temporada,
  competiciones,
  equipos,
  organizadores,
  proveedores,
  catalogo,
  filtrosIniciales,
  abrirAlta,
}: {
  temporada: { id: string; nombre: string; cerrada: boolean }
  competiciones: CompeticionRow[]
  equipos: EquipoOpcion[]
  /** Organizadores de las competiciones de la temporada y los habilitados en ella (opciones del filtro). */
  organizadores: { id: string; nombre: string }[]
  /** Organizadores habilitados en la temporada (alta y edición). */
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  filtrosIniciales: FiltrosBarra
  abrirAlta: boolean
}) {
  const router = useRouter()
  const puedeCrear = !temporada.cerrada && equipos.length > 0
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState<FiltrosBarra>(filtrosIniciales)
  const [modalAlta, setModalAlta] = useState(abrirAlta && puedeCrear)
  const [detalle, setDetalle] = useState<{ competicion: CompeticionRow; borrar: boolean } | null>(null)
  const [sincronizandoId, setSincronizandoId] = useState<string | null>(null)
  const [sincronizandoTodo, setSincronizandoTodo] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)

  const filas = filtrarCompeticiones(competiciones, { busqueda, ...filtros })
  const hrefTemporada = `/admin/temporadas/${temporada.id}`
  const haySincronizable = competiciones.some(esSincronizable)

  async function sincronizarTodo() {
    setSincronizandoTodo(true)
    setAviso(null)
    const resultado = await sincronizarTemporadaAction(temporada.id)
    setSincronizandoTodo(false)

    if (!resultado.ok) {
      setAviso({ tono: 'error', texto: resultado.error })
      return
    }
    setAviso(textoSincronizacionTemporada(resultado))
    router.refresh()
  }

  async function sincronizarFila(competicion: CompeticionRow) {
    setSincronizandoId(competicion.id)
    setAviso(null)
    const resultado = await sincronizarCompeticionAction(competicion.id)
    setSincronizandoId(null)

    if (!resultado.ok) {
      setAviso({ tono: 'error', texto: `${competicion.equipoNombre}: ${resultado.error}` })
    } else {
      setAviso({ tono: 'exito', texto: `${competicion.equipoNombre}: ${etiquetaCompeticion(competicion)} actualizada.` })
    }
    router.refresh()
  }

  function alTerminarDetalle() {
    setDetalle(null)
    router.refresh()
  }

  function estado(c: CompeticionRow) {
    const error = mensajeErrorSincronizacion(c.ultimoError)
    return (
      <span className="flex flex-col items-start gap-0.5">
        <StatusBadge label={ETIQUETA_ESTADO_SYNC[c.estadoSync] ?? c.estadoSync} tono={TONO_ESTADO_SYNC[c.estadoSync] ?? 'neutral'} />
        {c.estadoSync === 'error' && error && <span className="line-clamp-2 font-body text-xs text-danger">{error}</span>}
        {c.terminada && c.fechaFin && <span className="font-body text-xs text-text-secondary">Terminada el {fechaFinLegible(c.fechaFin)}</span>}
      </span>
    )
  }

  const columnas: DataTableColumna<CompeticionRow>[] = [
    {
      id: 'competicion',
      etiqueta: 'Competición',
      ordenable: true,
      valorOrden: etiquetaCompeticion,
      render: (c) => <span className="font-medium text-ink">{etiquetaCompeticion(c)}</span>,
    },
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (c) => c.equipoNombre, render: (c) => c.equipoNombre },
    { id: 'organizador', etiqueta: 'Organizador', ordenable: true, valorOrden: (c) => c.proveedorNombre, render: (c) => c.proveedorNombre },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (c) => ETIQUETA_ESTADO_SYNC[c.estadoSync] ?? c.estadoSync, render: estado },
  ]

  function accionesFila(competicion: CompeticionRow) {
    return (
      <>
        {esSincronizable(competicion) && !temporada.cerrada && (
          <button
            type="button"
            onClick={() => sincronizarFila(competicion)}
            disabled={sincronizandoId !== null || sincronizandoTodo}
            className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club disabled:opacity-50"
            aria-label={`Sincronizar ahora ${competicion.equipoNombre}`}
            title="Sincronizar ahora"
          >
            <RefreshCw size={16} className={sincronizandoId === competicion.id ? 'animate-spin' : ''} />
          </button>
        )}
        {!temporada.cerrada && (
          <button
            type="button"
            onClick={() => setDetalle({ competicion, borrar: true })}
            className="rounded-lg p-1.5 text-danger hover:bg-marfil"
            aria-label={`Borrar ${competicion.equipoNombre}`}
            title="Borrar"
          >
            <Trash2 size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setDetalle({ competicion, borrar: false })}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club"
          aria-label={`Ver detalle ${competicion.equipoNombre}`}
          title="Ver detalle y clasificación"
        >
          <ChevronRight size={16} />
        </button>
      </>
    )
  }

  function tarjetaMovil(competicion: CompeticionRow) {
    const datos: DataCardDato[] = [
      { icono: <Users size={16} />, etiqueta: 'Equipo', valor: competicion.equipoNombre },
      { icono: <Trophy size={16} />, etiqueta: 'Organizador', valor: competicion.proveedorNombre },
    ]
    const error = competicion.estadoSync === 'error' ? mensajeErrorSincronizacion(competicion.ultimoError) : null
    if (error) datos.push({ icono: <CircleAlert size={16} />, etiqueta: 'Motivo', valor: error })
    if (competicion.terminada && competicion.fechaFin) {
      datos.push({ icono: <CalendarDays size={16} />, etiqueta: 'Terminada', valor: fechaFinLegible(competicion.fechaFin) })
    }

    return (
      <DataCard
        variante="compacta"
        iniciales={competicion.equipoNombre.slice(0, 2).toUpperCase()}
        estadoLabel={ETIQUETA_ESTADO_SYNC[competicion.estadoSync] ?? competicion.estadoSync}
        tono={TONO_ESTADO_SYNC[competicion.estadoSync] ?? 'neutral'}
        nombre={etiquetaCompeticion(competicion)}
        subtitulo={competicion.equipoNombre}
        datos={datos}
        acciones={accionesFila(competicion)}
      />
    )
  }

  const todos = (label: string) => ({ value: '', label })

  return (
    <div className="flex flex-col gap-6">
      <Link href={hrefTemporada} className="flex items-center gap-1 self-start font-body text-sm text-text-secondary hover:text-ink">
        <ChevronLeft size={16} aria-hidden="true" />
        {temporada.nombre}
      </Link>

      <AdminPageHeader
        titulo="Competiciones"
        subtitulo={`${temporada.nombre}${temporada.cerrada ? ' · cerrada, solo consulta' : ''}`}
        buscarValor={busqueda}
        buscarPlaceholder="Buscar competición o equipo…"
        onBuscarChange={setBusqueda}
        botonLabel={puedeCrear ? 'Nueva competición' : undefined}
        onBotonClick={puedeCrear ? () => setModalAlta(true) : undefined}
      />

      <FilterBar
        filtros={[
          { id: 'equipo', etiqueta: 'Equipo', opciones: [todos('Todos'), ...equipos.map((e) => ({ value: e.id, label: e.nombre }))] },
          { id: 'organizador', etiqueta: 'Organizador', opciones: [todos('Todos'), ...organizadores.map((o) => ({ value: o.id, label: o.nombre }))] },
          { id: 'estado', etiqueta: 'Estado', opciones: [todos('Todos'), ...ESTADOS_SYNC.map((e) => ({ value: e, label: ETIQUETA_ESTADO_SYNC[e] }))] },
        ]}
        valores={filtros}
        onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))}
        resultados={filas.length}
      />

      {haySincronizable && !temporada.cerrada && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-sm text-text-secondary">
            «Actualizar todo» trae de cada organizador los partidos y la clasificación de todas las competiciones de la temporada.
          </p>
          <SecondaryButton
            type="button"
            onClick={sincronizarTodo}
            disabled={sincronizandoTodo || sincronizandoId !== null}
            className="flex shrink-0 items-center gap-2"
          >
            <RefreshCw size={16} aria-hidden="true" className={sincronizandoTodo ? 'animate-spin' : ''} />
            {sincronizandoTodo ? 'Actualizando…' : 'Actualizar todo'}
          </SecondaryButton>
        </div>
      )}

      {aviso && (
        <p role="status" className={`font-body text-sm ${aviso.tono === 'error' ? 'text-danger' : 'text-success'}`}>
          {aviso.texto}
        </p>
      )}

      {competiciones.length === 0 ? (
        <EmptyState
          icono={<Trophy size={48} className="text-club" />}
          titulo="Sin competiciones"
          descripcion={
            equipos.length === 0
              ? 'Esta temporada todavía no tiene ningún equipo al que enlazar una competición.'
              : 'Todavía no hay ninguna competición enlazada para esta temporada.'
          }
          primario={puedeCrear ? { label: 'Nueva competición', onClick: () => setModalAlta(true) } : undefined}
        />
      ) : (
        <DataTable
          columnas={columnas}
          filas={filas}
          claveFila={(c) => c.id}
          accionesPorFila={accionesFila}
          renderMobile={tarjetaMovil}
          pageSize={20}
          estadoVacio={<p className="font-body text-sm text-text-secondary">Ninguna competición coincide con la búsqueda o los filtros.</p>}
        />
      )}

      {modalAlta && (
        <Modal titulo="Nueva competición" onCerrar={() => setModalAlta(false)} ancho="md" conCerrar>
          <FormularioCompeticion
            temporadaId={temporada.id}
            equipos={equipos}
            proveedores={proveedores}
            catalogo={catalogo}
            onCreado={() => {
              setModalAlta(false)
              router.refresh()
            }}
          />
        </Modal>
      )}

      {detalle && (
        <ModalCompeticion
          temporadaId={temporada.id}
          competiciones={grupoDe(competiciones, detalle.competicion)}
          inicialId={detalle.competicion.id}
          inicialBorrado={detalle.borrar}
          equipos={equipos}
          proveedores={proveedores}
          catalogo={catalogo}
          temporadaCerrada={temporada.cerrada}
          onCerrar={() => setDetalle(null)}
          onSincronizado={alTerminarDetalle}
          onBorrado={alTerminarDetalle}
        />
      )}
    </div>
  )
}
