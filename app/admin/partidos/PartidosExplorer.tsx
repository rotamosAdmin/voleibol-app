'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Layers, MapPin, RefreshCw, Trophy, User } from 'lucide-react'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna, type DataTableOrden } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import MarcadorPartido from '@/components/deportista/MarcadorPartido'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { puedeActualizarResultadoPartido } from '@/lib/partidos/puedeActualizarResultadoPartido'
import type { IntervaloPartidos, OrdenPartidos } from '@/lib/partidos/intervaloPartidos'
import type { EntrenadorFiltroPartidos, EquipoFiltroPartidos, PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesActions'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'

const TODOS = 'todos'

/** Valor del filtro "Entrenador" para los partidos sin responsable (feature #636). */
const SIN_ENTRENADOR = 'sin-asignar'

/** Filtros de la `FilterBar` que viajan en la URL con su mismo nombre, en este orden (el orden, aparte). */
const FILTROS_URL = ['equipo', 'jornada', 'sede', 'entrenador'] as const

const ORDEN_POR_DEFECTO: OrdenPartidos = 'fecha-asc'

// Columna de la tabla que ordena cada criterio (el equipo, en la columna "Partido").
const COLUMNA_DE_CRITERIO = { fecha: 'fecha', jornada: 'jornada', equipo: 'partido', competicion: 'competicion' } as const
type Criterio = keyof typeof COLUMNA_DE_CRITERIO

function ordenDeTabla(orden: OrdenPartidos): DataTableOrden {
  const [criterio, direccion] = orden.split('-') as [Criterio, 'asc' | 'desc']
  return { columnaId: COLUMNA_DE_CRITERIO[criterio], direccion }
}

function ordenDesdeTabla(orden: DataTableOrden | null): OrdenPartidos {
  if (!orden) return ORDEN_POR_DEFECTO
  const criterio = (Object.keys(COLUMNA_DE_CRITERIO) as Criterio[]).find((c) => COLUMNA_DE_CRITERIO[c] === orden.columnaId)
  return criterio ? (`${criterio}-${orden.direccion}` as OrdenPartidos) : ORDEN_POR_DEFECTO
}

const OPCIONES_INTERVALO: { id: IntervaloPartidos; etiqueta: string }[] = [
  { id: 'semana', etiqueta: 'Semana' },
  { id: 'mes', etiqueta: 'Mes' },
  { id: 'temporada', etiqueta: 'Temporada' },
]

type PartidosExplorerProps = {
  partidos: PartidoAdmin[]
  equipos: EquipoFiltroPartidos[]
  /** Opciones del filtro "Entrenador" (feature #636). */
  entrenadores: EntrenadorFiltroPartidos[]
  intervalo: IntervaloPartidos
  /** Semana/mes: texto del selector `‹ Hoy ›` e inicio (YYYY-MM-DD) del intervalo anterior/siguiente. Temporada: `null`. */
  navegacion: { rangoTexto: string; inicioAnterior: string; inicioSiguiente: string } | null
  /** Nombre de la temporada activa (intervalo "Temporada"), `null` si no hay ninguna. */
  temporadaNombre: string | null
  filtrosIniciales: { equipo: string; jornada: string; sede: string; entrenador: string; orden: OrdenPartidos }
}

function compararTexto(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })
}

/**
 * Empates (misma jornada, equipo o competición) siempre por fecha ascendente;
 * sin jornada o sin competición, al final en ambos sentidos. La jornada es
 * texto: se compara en orden numérico ("2" antes que "10").
 */
function ordenarPartidos(partidos: PartidoAdmin[], orden: OrdenPartidos): PartidoAdmin[] {
  const [criterio, direccion] = orden.split('-') as [Criterio, 'asc' | 'desc']
  const factor = direccion === 'asc' ? 1 : -1
  const porFecha = (a: PartidoAdmin, b: PartidoAdmin) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime()
  const opcionalAlFinal = (x: string | null, y: string | null) => {
    if (!x || !y) return x ? -1 : y ? 1 : 0
    return factor * compararTexto(x, y)
  }
  return [...partidos].sort((a, b) => {
    if (criterio === 'fecha') return factor * porFecha(a, b)
    if (criterio === 'equipo') return factor * compararTexto(a.equipoNombre, b.equipoNombre) || porFecha(a, b)
    if (criterio === 'jornada') return opcionalAlFinal(a.jornada, b.jornada) || porFecha(a, b)
    return opcionalAlFinal(a.competicionEtiqueta, b.competicionEtiqueta) || porFecha(a, b)
  })
}

function fechaTexto(fechaHora: string): string {
  return new Date(fechaHora).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
}

function horaTexto(fechaHora: string): string {
  return new Date(fechaHora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
}

function entrenadorTexto(partido: PartidoAdmin): string {
  return partido.entrenadorNombre ?? 'Sin asignar'
}

function coincideFiltros(p: PartidoAdmin, filtros: Record<string, string>): boolean {
  return (
    (filtros.equipo === TODOS || p.equipoId === filtros.equipo) &&
    (filtros.jornada === TODOS || p.jornada === filtros.jornada) &&
    (filtros.sede === TODOS || p.esLocal === (filtros.sede === 'local')) &&
    (filtros.entrenador === TODOS || (p.entrenadorId ?? SIN_ENTRENADOR) === filtros.entrenador)
  )
}

function sedeTexto(partido: PartidoAdmin): string {
  return textoLugarPartido(partido) ?? 'Visitante'
}

// DataCard no admite el tono "info" (solo StatusBadge) — mismo criterio que `PartidosDeTemporada`.
function tonoDataCard(estado: string): 'exito' | 'advertencia' | 'error' | 'neutral' {
  const tono = TONO_ESTADO_PARTIDO[estado]
  return tono && tono !== 'info' ? tono : 'neutral'
}

/**
 * Pantalla de Partidos de Administración (feature #632): todos los
 * partidos del club por semana, mes o temporada. Sin mockup propio, sigue el
 * patrón de `PartidosDeTemporada`/`OperacionesExplorer`: `FilterBar` +
 * `DataTable` en escritorio y `DataCard` en móvil.
 *
 * El intervalo va en la URL y lo resuelve el servidor (`?intervalo=…&inicio=…`,
 * como el `?inicio=` del Cuadrante); cambiarlo vuelve a cargar los datos.
 * Equipo, jornada, sede (local/visitante) y entrenador responsable
 * (feature #636) se filtran aquí. Ellos y el orden se guardan en la URL
 * (`history.replaceState`, sin recargar), así se conservan al cambiar de
 * semana, mes o intervalo.
 *
 * Se ordena pulsando las cabeceras Fecha, Jornada (feature #696), Partido
 * (por equipo) y Competición.
 * El orden lo guarda este componente (`DataTable#ordenExterno`), no la
 * tabla, para llevarlo en la URL como los filtros y para desempatar siempre
 * por fecha. En móvil (tarjetas, sin cabeceras) se ve en el orden elegido
 * en escritorio, por defecto fecha ascendente. El detalle de cada partido es el de
 * Deportista, como en "Hoy en el club" (#615). "Actualizar resultado" usa la
 * misma condición y la misma Server Action que allí (#620).
 *
 * Feature #636: el intervalo y el selector `‹ Hoy ›` van dentro de la
 * `FilterBar` (prop `inicio`), a la izquierda de los filtros, para no gastar
 * una fila aparte en escritorio.
 */
export default function PartidosExplorer({ partidos, equipos, entrenadores, intervalo, navegacion, temporadaNombre, filtrosIniciales }: PartidosExplorerProps) {
  const router = useRouter()
  const [filtros, setFiltros] = useState<Record<string, string>>(filtrosIniciales)
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoAdmin | null>(null)
  const [actualizandoId, setActualizandoId] = useState<string | null>(null)
  const [errorActualizar, setErrorActualizar] = useState<string | null>(null)

  function href(cambios: { intervalo?: IntervaloPartidos; inicio?: string | null }, valores: Record<string, string> = filtros): string {
    const params = new URLSearchParams()
    const nuevoIntervalo = cambios.intervalo ?? intervalo
    if (nuevoIntervalo !== 'semana') params.set('intervalo', nuevoIntervalo)
    if (cambios.inicio) params.set('inicio', cambios.inicio)
    for (const id of FILTROS_URL) if (valores[id] !== TODOS) params.set(id, valores[id])
    if (valores.orden !== ORDEN_POR_DEFECTO) params.set('orden', valores.orden)
    const query = params.toString()
    return `/admin/partidos${query ? `?${query}` : ''}`
  }

  function cambiarFiltro(id: string, valor: string) {
    const nuevos = { ...filtros, [id]: valor }
    setFiltros(nuevos)
    const inicio = new URLSearchParams(window.location.search).get('inicio')
    window.history.replaceState(null, '', href({ inicio }, nuevos))
  }

  async function actualizarResultado(partidoId: string) {
    setActualizandoId(partidoId)
    setErrorActualizar(null)
    const resultado = await actualizarResultadoPartidoAction(partidoId)
    setActualizandoId(null)

    if (!resultado.ok) {
      setErrorActualizar(resultado.error)
      return
    }
    router.refresh()
  }

  const jornadas = useMemo(() => {
    const valores = new Set(partidos.map((p) => p.jornada).filter((j): j is string => !!j))
    if (filtros.jornada !== TODOS) valores.add(filtros.jornada)
    return [...valores].sort(compararTexto)
  }, [partidos, filtros.jornada])

  const opcionesEquipo = useMemo(() => {
    const lista = [...equipos]
    if (filtros.equipo !== TODOS && !lista.some((e) => e.id === filtros.equipo)) lista.push({ id: filtros.equipo, nombre: 'Equipo seleccionado' })
    return lista
  }, [equipos, filtros.equipo])

  const opcionesEntrenador = useMemo(() => {
    const lista = [...entrenadores]
    if (filtros.entrenador !== TODOS && filtros.entrenador !== SIN_ENTRENADOR && !lista.some((e) => e.id === filtros.entrenador)) {
      lista.push({ id: filtros.entrenador, nombre: 'Entrenador seleccionado' })
    }
    return lista
  }, [entrenadores, filtros.entrenador])

  const partidosVisibles = useMemo(
    () => ordenarPartidos(partidos.filter((p) => coincideFiltros(p, filtros)), filtros.orden as OrdenPartidos),
    [partidos, filtros]
  )

  const filtrosBarra = [
    { id: 'equipo', etiqueta: 'Equipo', opciones: [{ value: TODOS, label: 'Todos' }, ...opcionesEquipo.map((e) => ({ value: e.id, label: e.nombre }))] },
    { id: 'jornada', etiqueta: 'Jornada', opciones: [{ value: TODOS, label: 'Todas' }, ...jornadas.map((j) => ({ value: j, label: `Jornada ${j}` }))] },
    {
      id: 'sede',
      etiqueta: 'Sede',
      opciones: [
        { value: TODOS, label: 'Todos' },
        { value: 'local', label: 'Local' },
        { value: 'visitante', label: 'Visitante' },
      ],
    },
    {
      id: 'entrenador',
      etiqueta: 'Entrenador',
      opciones: [
        { value: TODOS, label: 'Todos' },
        { value: SIN_ENTRENADOR, label: 'Sin asignar' },
        ...opcionesEntrenador.map((e) => ({ value: e.id, label: e.nombre })),
      ],
    },
  ]

  const columnas: DataTableColumna<PartidoAdmin>[] = [
    {
      id: 'fecha',
      etiqueta: 'Fecha',
      ordenable: true,
      render: (p) =>
        p.fechaPorConfirmar ? (
          <p className="text-text-secondary">{TEXTO_FECHA_POR_CONFIRMAR}</p>
        ) : (
          <div className="whitespace-nowrap">
            <p className="font-medium text-ink">{fechaTexto(p.fechaHora)}</p>
            <p className="text-xs text-text-secondary">{horaTexto(p.fechaHora)}</p>
          </div>
        ),
    },
    {
      id: 'jornada',
      etiqueta: 'Jornada',
      ordenable: true,
      render: (p) => (p.jornada ? <span className="text-ink">{p.jornada}</span> : <span className="text-text-secondary">—</span>),
    },
    {
      id: 'partido',
      etiqueta: 'Partido',
      ordenable: true,
      render: (p) => (
        <p className="font-medium text-ink">
          {p.equipoNombre} vs {p.rival}
        </p>
      ),
    },
    { id: 'competicion', etiqueta: 'Competición', ordenable: true, render: (p) => <span className="text-text-secondary">{p.competicionEtiqueta ?? '—'}</span> },
    { id: 'sede', etiqueta: 'Lugar', render: (p) => <span className="text-text-secondary">{sedeTexto(p)}</span> },
    {
      id: 'entrenador',
      etiqueta: 'Entrenador',
      render: (p) => <span className={p.entrenadorNombre ? 'text-ink' : 'text-text-secondary'}>{entrenadorTexto(p)}</span>,
    },
    {
      id: 'resultado',
      etiqueta: 'Resultado',
      render: (p) => (p.estado === 'finalizado' ? <MarcadorPartido partido={p} /> : <span className="text-text-secondary">—</span>),
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      render: (p) => <StatusBadge label={ETIQUETA_ESTADO_PARTIDO[p.estado] ?? p.estado} tono={TONO_ESTADO_PARTIDO[p.estado] ?? 'neutral'} />,
    },
  ]

  function accionesFila(partido: PartidoAdmin) {
    const actualizando = actualizandoId === partido.id
    return (
      <div className="flex items-center justify-end gap-1">
        {puedeActualizarResultadoPartido(partido, partido.resultadoSincronizable) && (
          <button
            type="button"
            onClick={() => actualizarResultado(partido.id)}
            disabled={actualizando}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-marfil hover:text-club disabled:opacity-50"
            aria-label="Actualizar resultado"
            title="Actualizar resultado"
          >
            <RefreshCw size={16} strokeWidth={1.75} className={actualizando ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setPartidoAbierto(partido)}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-marfil hover:text-club"
          aria-label="Ver detalle"
          title="Ver detalle"
        >
          <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    )
  }

  function tarjetaMovil(partido: PartidoAdmin) {
    const datos: DataCardDato[] = []
    if (partido.estado === 'finalizado' && partido.setsFavor !== null && partido.setsContra !== null) {
      datos.push({ icono: <Trophy size={16} />, etiqueta: 'Resultado', valor: `${partido.setsFavor} - ${partido.setsContra}` })
    }
    datos.push({ icono: <MapPin size={16} />, etiqueta: 'Lugar', valor: sedeTexto(partido) })
    datos.push({ icono: <User size={16} />, etiqueta: 'Entrenador', valor: entrenadorTexto(partido) })
    if (partido.competicionEtiqueta) datos.push({ icono: <Layers size={16} />, etiqueta: 'Competición', valor: partido.competicionEtiqueta })

    return (
      <DataCard
        variante="compacta"
        iniciales={partido.rival.slice(0, 2).toUpperCase()}
        estadoLabel={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado}
        tono={tonoDataCard(partido.estado)}
        nombre={`${partido.equipoNombre} vs ${partido.rival}`}
        subtitulo={[...(partido.fechaPorConfirmar ? [TEXTO_FECHA_POR_CONFIRMAR] : [fechaTexto(partido.fechaHora), horaTexto(partido.fechaHora)]), partido.jornada ? `Jornada ${partido.jornada}` : null].filter(Boolean).join(' · ')}
        datos={datos}
        acciones={accionesFila(partido)}
      />
    )
  }

  const sinTemporada = intervalo === 'temporada' && !temporadaNombre

  const controlesIntervalo = (
    <>
      <SegmentTabs opciones={OPCIONES_INTERVALO} activa={intervalo} onCambiar={(id) => router.push(href({ intervalo: id as IntervaloPartidos }))} />

      {navegacion ? (
        <SelectorSemanaCuadrante
          rangoTexto={navegacion.rangoTexto}
          hrefAnterior={href({ inicio: navegacion.inicioAnterior })}
          hrefSiguiente={href({ inicio: navegacion.inicioSiguiente })}
          hrefHoy={href({})}
          unidad={intervalo === 'mes' ? 'Mes' : 'Semana'}
        />
      ) : (
        temporadaNombre && <span className="font-body text-sm font-medium text-ink">Temporada {temporadaNombre}</span>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        inicio={controlesIntervalo}
        filtros={sinTemporada ? [] : filtrosBarra}
        valores={filtros}
        onCambiar={cambiarFiltro}
        resultados={sinTemporada ? undefined : partidosVisibles.length}
      />

      {sinTemporada ? (
        <div className="rounded-lg border border-line bg-surface p-8">
          <EmptyState
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo="Sin temporada activa"
            descripcion="No hay ninguna temporada activa de la que mostrar partidos."
          />
        </div>
      ) : (
        <>
          {errorActualizar && (
            <p role="alert" className="font-body text-sm text-danger">
              {errorActualizar}
            </p>
          )}

          <DataTable
            columnas={columnas}
            filas={partidosVisibles}
            claveFila={(p) => p.id}
            accionesPorFila={accionesFila}
            renderMobile={tarjetaMovil}
            pageSize={20}
            ordenExterno={{
              orden: ordenDeTabla(filtros.orden as OrdenPartidos),
              onCambiar: (orden) => cambiarFiltro('orden', ordenDesdeTabla(orden)),
            }}
            estadoVacio={
              <EmptyState
                compacta
                icono={<VolleyballIcon size={32} className="text-club" />}
                titulo="Sin partidos"
                descripcion={
                  partidos.length === 0 ? 'No hay partidos en este intervalo.' : 'Ningún partido coincide con los filtros seleccionados.'
                }
              />
            }
          />
        </>
      )}

      {partidoAbierto &&
        (partidoAbierto.estado === 'finalizado' ? (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
        ) : (
          <DetalleProximoPartidoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} sinAsistencia />
        ))}
    </div>
  )
}
