'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Swords, Eye } from 'lucide-react'
import InfoBlock from '@/components/ui/InfoBlock'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import { formatoFecha } from '@/lib/formatoFecha'
import { ESTADOS_PARTIDO, ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import FormularioPartido from './FormularioPartido'
import ModalPartido from './ModalPartido'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'

export type PartidoRow = {
  id: string
  equipoId: string
  equipoNombre: string
  rival: string
  fechaHora: string
  /** Feature #689: la federación aún no lo ha programado (`partidos.fecha_por_confirmar`). */
  fechaPorConfirmar: boolean
  esLocal: boolean
  canchaId: string | null
  canchaNombre: string | null
  pabellonNombre: string | null
  lugar: string | null
  direccion: string | null
  jornada: string | null
  competicion: string | null
  entrenadorId: string | null
  entrenadorNombre: string | null
  estado: string
}

/**
 * Fecha y hora del partido. Si la federación aún no lo ha programado
 * (feature #689), la fecha de su jornada y "Fecha y hora por confirmar"
 * (feature #743).
 */
export function fechaTexto(partido: Pick<PartidoRow, 'fechaHora' | 'fechaPorConfirmar'>): string {
  if (!partido.fechaPorConfirmar) return formatoFecha(partido.fechaHora)
  const fecha = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(partido.fechaHora))
  return `${fecha} · ${TEXTO_FECHA_POR_CONFIRMAR}`
}

export type EquipoOpcion = { id: string; nombre: string; entrenadorPrincipalId: string | null }
export type EntrenadorOpcion = { id: string; nombre: string }
type CanchaOpcion = { id: string; nombre: string }
export type PabellonOpcion = { id: string; nombre: string; canchas: CanchaOpcion[] }

const TODOS = 'todos'

// DataCard no admite el tono "info" (solo StatusBadge) — "confirmado" cae a neutral aquí.
function tonoDataCard(estado: string): 'exito' | 'advertencia' | 'error' | 'neutral' {
  const tono = TONO_ESTADO_PARTIDO[estado]
  return tono && tono !== 'info' ? tono : 'neutral'
}

function sedeTexto(partido: PartidoRow): string {
  return textoLugarPartido(partido) ?? 'Visitante'
}

type PartidosDeTemporadaProps = {
  partidos: PartidoRow[]
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  temporadaCerrada: boolean
}

/**
 * Sección "Partidos" de la ficha de temporada (issue #346, Fase 5 del
 * análisis #239) — mismo patrón que "Tutores" en `FichaFamilia` (`InfoBlock`
 * con `accion` de alta + `DataTable`) y que `OperacionesExplorer`
 * (`FilterBar` + `DataTable` + `DataCard` en móvil). Sin ruta ni entrada de
 * menú propia: un partido pertenece siempre a un equipo de una temporada
 * concreta, así que vive aquí, no en una sección global de Administración.
 */
export default function PartidosDeTemporada({ partidos, equipos, entrenadores, pabellones, temporadaCerrada }: PartidosDeTemporadaProps) {
  const router = useRouter()
  const [filtros, setFiltros] = useState<Record<string, string>>({ equipo: TODOS, estado: TODOS })
  const [modalNuevoAbierto, setModalNuevoAbierto] = useState(false)
  const [partidoSeleccionado, setPartidoSeleccionado] = useState<PartidoRow | null>(null)

  const partidosFiltrados = useMemo(
    () =>
      partidos.filter(
        (p) =>
          (filtros.equipo === TODOS || p.equipoId === filtros.equipo) &&
          (filtros.estado === TODOS || p.estado === filtros.estado)
      ),
    [partidos, filtros]
  )

  const columnas: DataTableColumna<PartidoRow>[] = [
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (p) => p.equipoNombre, render: (p) => p.equipoNombre },
    { id: 'rival', etiqueta: 'Rival', ordenable: true, valorOrden: (p) => p.rival, render: (p) => <span className="font-medium text-ink">{p.rival}</span> },
    { id: 'fecha', etiqueta: 'Fecha', ordenable: true, valorOrden: (p) => p.fechaHora, render: fechaTexto },
    { id: 'sede', etiqueta: 'Sede', render: sedeTexto },
    {
      id: 'estado',
      etiqueta: 'Estado',
      ordenable: true,
      valorOrden: (p) => ETIQUETA_ESTADO_PARTIDO[p.estado] ?? p.estado,
      render: (p) => <StatusBadge label={ETIQUETA_ESTADO_PARTIDO[p.estado] ?? p.estado} tono={TONO_ESTADO_PARTIDO[p.estado] ?? 'neutral'} />,
    },
  ]

  function accionesFila(partido: PartidoRow) {
    return (
      <button
        type="button"
        onClick={() => setPartidoSeleccionado(partido)}
        className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club"
        aria-label="Gestionar partido"
        title="Ver detalle, editar o cambiar de estado"
      >
        <Eye size={16} />
      </button>
    )
  }

  function tarjetaMovil(partido: PartidoRow) {
    const datos: DataCardDato[] = [{ icono: <Swords size={16} />, etiqueta: 'Sede', valor: sedeTexto(partido) }]
    if (partido.entrenadorNombre) datos.push({ icono: <Swords size={16} />, etiqueta: 'Entrenador', valor: partido.entrenadorNombre })

    return (
      <DataCard
        variante="compacta"
        iniciales={partido.rival.slice(0, 2).toUpperCase()}
        estadoLabel={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado}
        tono={tonoDataCard(partido.estado)}
        nombre={`${partido.equipoNombre} vs ${partido.rival}`}
        subtitulo={fechaTexto(partido)}
        datos={datos}
        acciones={accionesFila(partido)}
      />
    )
  }

  const filtrosBarra = [
    { id: 'equipo', etiqueta: 'Equipo', opciones: [{ value: TODOS, label: 'Todos' }, ...equipos.map((e) => ({ value: e.id, label: e.nombre }))] },
    {
      id: 'estado',
      etiqueta: 'Estado',
      opciones: [{ value: TODOS, label: 'Todos' }, ...ESTADOS_PARTIDO.map((e) => ({ value: e, label: ETIQUETA_ESTADO_PARTIDO[e] }))],
    },
  ]

  return (
    <InfoBlock
      icono={<Swords size={18} aria-hidden="true" />}
      titulo="Partidos"
      accion={equipos.length > 0 && !temporadaCerrada ? { label: '+ Nuevo partido', onClick: () => setModalNuevoAbierto(true) } : undefined}
    >
      {partidos.length === 0 ? (
        <EmptyState
          compacta
          icono={<Swords size={32} className="text-club" />}
          titulo="Sin partidos"
          descripcion={
            equipos.length === 0
              ? 'Esta temporada todavía no tiene ningún equipo al que asociar un partido.'
              : 'Todavía no hay ningún partido programado para esta temporada.'
          }
          primario={equipos.length > 0 && !temporadaCerrada ? { label: '+ Nuevo partido', onClick: () => setModalNuevoAbierto(true) } : undefined}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <FilterBar filtros={filtrosBarra} valores={filtros} onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))} resultados={partidosFiltrados.length} />
          <DataTable
            columnas={columnas}
            filas={partidosFiltrados}
            claveFila={(p) => p.id}
            accionesPorFila={accionesFila}
            renderMobile={tarjetaMovil}
            estadoVacio={<p className="text-sm font-body text-text-secondary">Ningún partido coincide con los filtros seleccionados.</p>}
          />
        </div>
      )}

      {modalNuevoAbierto && (
        <Modal titulo="Nuevo partido" onCerrar={() => setModalNuevoAbierto(false)}>
          <FormularioPartido
            equipos={equipos}
            entrenadores={entrenadores}
            pabellones={pabellones}
            onCreado={() => {
              setModalNuevoAbierto(false)
              router.refresh()
            }}
          />
        </Modal>
      )}

      {partidoSeleccionado && (
        <ModalPartido
          partido={partidoSeleccionado}
          equipos={equipos}
          entrenadores={entrenadores}
          pabellones={pabellones}
          onCerrar={() => setPartidoSeleccionado(null)}
          onGuardado={() => {
            setPartidoSeleccionado(null)
            router.refresh()
          }}
        />
      )}
    </InfoBlock>
  )
}
