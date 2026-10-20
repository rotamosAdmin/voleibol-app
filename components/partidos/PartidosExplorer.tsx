'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CalendarDays, ChevronDown, RefreshCw } from 'lucide-react'
import FilterBar, { CampoFilterBar, CLASE_SELECT_FILTRO } from '@/components/ui/FilterBar'
import WeekSelector from '@/components/ui/WeekSelector'
import EmptyState from '@/components/ui/EmptyState'
import SecondaryButton from '@/components/ui/SecondaryButton'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import EnlaceIrATemporada from '@/components/competiciones/EnlaceIrATemporada'
import { puedeActualizarResultadoPartido } from '@/lib/partidos/puedeActualizarResultadoPartido'
import {
  INTERVALO_POR_DEFECTO,
  guardarIntervaloPreferido,
  type IntervaloPartidos,
} from '@/lib/partidos/intervaloPartidos'
import { compararJornadas, jornadaActual, jornadasDePartidos, jornadasVecinas } from '@/lib/partidos/jornadaPartidos'
import { puedeGuardarEnCalendario } from '@/lib/partidos/eventoCalendario'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import type { EntrenadorFiltroPartidos, EquipoFiltroPartidos, PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { AccionesGestionPartidos, OpcionesGestionPartidos, PartidoEditable } from '@/lib/partidos/gestionPartidos'
import FilaPartidoModulo from './FilaPartidoModulo'
import PanelClasificacionPartidos from './PanelClasificacionPartidos'
import FiltrosPartidosMovil from './FiltrosPartidosMovil'
import ModalPartido from './ModalPartido'
import GuardarEnCalendario from './GuardarEnCalendario'
import { useZonaClub } from '@/components/ProveedorZonaClub'

const TODOS = 'todos'

/** Valor del filtro "Entrenador" para los partidos sin responsable (feature #636). */
const SIN_ENTRENADOR = 'sin-asignar'

/** Filas que se pintan de entrada y que añade cada "Mostrar más" (una temporada entera son cientos). */
const FILAS_POR_TANDA = 30

/** Feature #807: Jornada, la primera. */
const OPCIONES_INTERVALO: { id: IntervaloPartidos; etiqueta: string }[] = [
  { id: 'jornada', etiqueta: 'Jornada' },
  { id: 'semana', etiqueta: 'Semana' },
  { id: 'mes', etiqueta: 'Mes' },
  { id: 'temporada', etiqueta: 'Temporada' },
]

type PartidosExplorerProps = {
  /**
   * `'admin'` (feature #632): filtro "Entrenador", "Actualizar resultado" y
   * detalle de un partido pendiente en el modal de Deportista.
   * `'entrenador'` (feature #704): un partido pendiente abre
   * `/entrenador/partido/[id]` (balones, reasignar, aplazar, incidencia).
   * `'publico'` (feature #728, web pública sin usuario): como Entrenador
   * (sin filtro "Entrenador" ni "Actualizar resultado"), pero un partido
   * pendiente abre su detalle de solo lectura, como en Admin.
   */
  modo: 'admin' | 'entrenador' | 'publico'
  /**
   * "Actualizar resultado" (Admin) — `actualizarResultadoPartidoAction`.
   * Por prop y no importada aquí (feature #728): una Server Action impide
   * la exportación estática de la web pública, que también usa este
   * componente.
   */
  actualizarResultado?: (partidoId: string) => Promise<{ ok: true } | { ok: false; error: string; enlace?: string }>
  /**
   * Feature #755 (solo `'admin'`): «Gestionar partido» en el detalle abre
   * `ModalPartido` (editar y cambiar de estado). Las Server Actions llegan
   * por prop por lo mismo que `actualizarResultado`. Solo en los partidos
   * de un equipo de `opciones.equipos` (temporada activa y abierta).
   */
  gestion?: { acciones: AccionesGestionPartidos; opciones: OpcionesGestionPartidos }
  /** Ruta de la pantalla, base de los enlaces de intervalo y filtros en la URL. */
  ruta: string
  partidos: PartidoAdmin[]
  equipos: EquipoFiltroPartidos[]
  /** Opciones del filtro "Entrenador" (feature #636), solo en `'admin'`. */
  entrenadores: EntrenadorFiltroPartidos[]
  /** Clasificaciones de la columna derecha (`PanelClasificacionPartidos`). */
  clasificaciones: ClasificacionDeEquipo[]
  /** Equipos de esas clasificaciones (nombre para el selector y el rótulo). */
  equiposClasificacion: { id: string; nombre: string }[]
  /** "Ver clasificación completa" de la columna derecha (Admin). */
  hrefClasificacionCompleta?: string
  intervalo: IntervaloPartidos
  /** Semana/mes: texto del selector `‹ Hoy ›` e inicio (YYYY-MM-DD) del intervalo anterior/siguiente. Temporada y Jornada: `null`. */
  navegacion: { rangoTexto: string; inicioAnterior: string; inicioSiguiente: string } | null
  /** Nombre de la temporada activa (intervalos "Temporada" y "Jornada"), `null` si no hay ninguna. */
  temporadaNombre: string | null
  /**
   * Filtros de la URL. `jugados` (feature #807): `'mostrar'` si se ha
   * desmarcado «Ocultar partidos jugados»; cualquier otro valor la deja
   * marcada, como al entrar.
   */
  filtrosIniciales: { equipo: string; jornada: string; sede: string; entrenador: string; jugados?: string }
  /** Feature #807: nombre del club, en la descripción del evento de «Guardar en calendario». */
  nombreClub?: string
}

function coincideFiltros(p: PartidoAdmin, filtros: Record<string, string>): boolean {
  return (
    (filtros.equipo === TODOS || p.equipoId === filtros.equipo) &&
    (filtros.jornada === TODOS || p.jornada === filtros.jornada) &&
    (filtros.sede === TODOS || p.esLocal === (filtros.sede === 'local')) &&
    (filtros.entrenador === TODOS || (p.entrenadorId ?? SIN_ENTRENADOR) === filtros.entrenador)
  )
}

/**
 * Módulo Partidos (feature #632 en Admin; feature #704, épica #703, en
 * Entrenador · mockup `docs/mockups/matches/Partidos_Entrenador_Desktop.png`):
 * una vista general con todos los partidos del intervalo, disputados y
 * pendientes juntos, por fecha ascendente, y la clasificación a la derecha.
 *
 * El intervalo (Semana/Mes/Temporada + `‹ Hoy ›`; Mes por defecto, feature
 * #758) va en la URL y lo resuelve el servidor (`?intervalo=…&inicio=…`); cambiarlo vuelve a cargar los
 * datos. Equipo, jornada, sede (local/visitante) y, en Admin, entrenador
 * responsable (feature #636) se filtran aquí y se guardan en la URL
 * (`history.replaceState`, sin recargar), así se conservan al cambiar de
 * semana, mes o intervalo. El filtro "Equipo" decide también la
 * clasificación de la derecha. Si el intervalo tiene partidos pero los
 * filtros los ocultan todos, "Demasiados filtros" con "Quitar filtros"
 * (feature #758).
 *
 * Cada fila (`FilaPartidoModulo`) abre, si el partido ya se disputó, el
 * detalle con el resultado (`DetallePartidoJugadoModal`); si no, el detalle
 * de un partido pendiente de cada rol (ver `modo`). "Actualizar resultado"
 * (Admin) usa la misma condición y Server Action que "Hoy en el club" (#620).
 *
 * Feature #755 (Admin): el detalle lleva «Gestionar partido», que abre
 * `ModalPartido` para editarlo o cambiar su estado (ver `gestion`).
 *
 * En móvil (feature #741), en vez de la `FilterBar`, `FiltrosPartidosMovil`:
 * barra plegada "Filtros (n)" con los filtros en un panel, que se aplican
 * de una vez con "Aplicar"; el periodo y su navegación van fuera del panel,
 * bajo la barra (`periodoMovil`, feature #810).
 */
export default function PartidosExplorer({
  modo,
  actualizarResultado: actualizarResultadoAccion,
  gestion,
  ruta,
  partidos,
  equipos,
  entrenadores,
  clasificaciones,
  equiposClasificacion,
  hrefClasificacionCompleta,
  intervalo,
  navegacion,
  temporadaNombre,
  filtrosIniciales,
  nombreClub,
}: PartidosExplorerProps) {
  const zona = useZonaClub()
  const router = useRouter()
  const [filtros, setFiltros] = useState<Record<string, string>>(filtrosIniciales)
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoAdmin | null>(null)
  const [partidoGestionado, setPartidoGestionado] = useState<PartidoEditable | null>(null)
  const [actualizandoId, setActualizandoId] = useState<string | null>(null)
  const [errorActualizar, setErrorActualizar] = useState<{ texto: string; enlace?: string } | null>(null)
  const [filasVisibles, setFilasVisibles] = useState(FILAS_POR_TANDA)
  const [mostrarJugados, setMostrarJugados] = useState(filtrosIniciales.jugados === 'mostrar')
  const esAdmin = modo === 'admin'
  const idsFiltro = esAdmin ? (['equipo', 'jornada', 'sede', 'entrenador'] as const) : (['equipo', 'jornada', 'sede'] as const)

  const enJornada = intervalo === 'jornada'

  function href(
    cambios: { intervalo?: IntervaloPartidos; inicio?: string | null },
    valores: Record<string, string> = filtros,
    jugados: boolean = mostrarJugados
  ): string {
    const params = new URLSearchParams()
    const nuevoIntervalo = cambios.intervalo ?? intervalo
    if (nuevoIntervalo !== INTERVALO_POR_DEFECTO) params.set('intervalo', nuevoIntervalo)
    if (cambios.inicio) params.set('inicio', cambios.inicio)
    for (const id of idsFiltro) if (valores[id] !== TODOS) params.set(id, valores[id])
    if (jugados) params.set('jugados', 'mostrar')
    const query = params.toString()
    return `${ruta}${query ? `?${query}` : ''}`
  }

  /**
   * Otro periodo (feature #807): se recuerda en el navegador y, al salir de
   * Jornada, el filtro Jornada reaparece en «Todas»; al entrar, la jornada
   * elegida en el filtro (si la hay) es la que se ve.
   */
  function cambiarIntervalo(nuevo: IntervaloPartidos, inicio: string | null = null, valores: Record<string, string> = filtros) {
    guardarIntervaloPreferido(nuevo)
    const conJornada = enJornada && nuevo !== 'jornada' ? { ...valores, jornada: TODOS } : valores
    router.push(href({ intervalo: nuevo, inicio }, conJornada))
  }

  function cambiarJugados(mostrar: boolean) {
    setMostrarJugados(mostrar)
    setFilasVisibles(FILAS_POR_TANDA)
    const inicio = new URLSearchParams(window.location.search).get('inicio')
    window.history.replaceState(null, '', href({ inicio }, filtros, mostrar))
  }

  function cambiarFiltro(id: string, valor: string) {
    aplicarFiltros({ ...filtros, [id]: valor })
  }

  function aplicarFiltros(cambios: Record<string, string>) {
    // Sobre los actuales: quien solo trae los filtros visibles (fuera de
    // Admin, sin "Entrenador") no deja ninguno sin valor, que lo ocultaría todo.
    const nuevos = { ...filtros, ...cambios }
    setFiltros(nuevos)
    setFilasVisibles(FILAS_POR_TANDA)
    const inicio = new URLSearchParams(window.location.search).get('inicio')
    window.history.replaceState(null, '', href({ inicio }, nuevos))
  }

  async function actualizarResultado(partidoId: string) {
    setActualizandoId(partidoId)
    setErrorActualizar(null)
    const resultado = await actualizarResultadoAccion!(partidoId)
    setActualizandoId(null)

    if (!resultado.ok) {
      setErrorActualizar({ texto: resultado.error, enlace: resultado.enlace })
      return
    }
    router.refresh()
  }

  function abrir(partido: PartidoAdmin) {
    if (partido.estado !== 'finalizado' && modo === 'entrenador') {
      router.push(`/entrenador/partido/${partido.id}`)
      return
    }
    setPartidoAbierto(partido)
  }

  /** Partido tal como lo edita `ModalPartido`, o `null` si no se puede gestionar desde aquí (ver `gestion`). */
  function editable(partido: PartidoAdmin): PartidoEditable | null {
    if (!esAdmin || !gestion || !partido.edicion || !gestion.opciones.equipos.some((e) => e.id === partido.equipoId)) return null
    return {
      id: partido.id,
      equipoId: partido.equipoId,
      rival: partido.rival,
      fechaHora: partido.fechaHora,
      fechaPorConfirmar: partido.fechaPorConfirmar ?? false,
      esLocal: partido.esLocal,
      ocupacion: partido.edicion.ocupacion,
      lugar: partido.lugar,
      direccion: partido.direccion,
      jornada: partido.jornada,
      competicion: partido.edicion.competicionLibre,
      entrenadorId: partido.edicion.entrenadorAsignadoId,
      estado: partido.estado,
      setsFavor: partido.setsFavor,
      setsContra: partido.setsContra,
      detalleSets: partido.detalleSets,
      setsPorPartido: partido.edicion.setsPorPartido,
      resultadoManual: partido.resultadoManual ?? false,
      sincronizado: partido.origen === 'sincronizado',
    }
  }

  function pieGestion(partido: PartidoAdmin) {
    const datos = editable(partido)
    if (!datos) return undefined
    return (
      <>
        <hr className="my-4 border-line" />
        <div className="flex justify-end">
          <SecondaryButton
            type="button"
            onClick={() => {
              setPartidoAbierto(null)
              setPartidoGestionado(datos)
            }}
          >
            Gestionar partido
          </SecondaryButton>
        </div>
      </>
    )
  }

  const jornadas = useMemo(() => {
    const valores = new Set(jornadasDePartidos(partidos))
    if (filtros.jornada !== TODOS) valores.add(filtros.jornada)
    return [...valores].sort(compararJornadas)
  }, [partidos, filtros.jornada])

  // Periodo Jornada (feature #807): se navega por las jornadas de los
  // partidos con los demás filtros; sin una elegida, la del próximo
  // partido pendiente (`jornadaActual`).
  const navegacionJornada = useMemo(() => {
    if (!enJornada) return null
    const base = partidos.filter((p) => coincideFiltros(p, { ...filtros, jornada: TODOS }))
    const lista = jornadasDePartidos(base)
    const actual = jornadaActual(base, fechaHoyEnZonaClub(zona).fechaISO, zona)
    const vista = filtros.jornada === TODOS ? actual : filtros.jornada
    return { lista, actual, vista, ...jornadasVecinas(lista, vista) }
  }, [enJornada, partidos, filtros, zona])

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

  const partidosFiltrados = useMemo(() => {
    // Con Jornada y ninguna jornada en la temporada, ningún partido (no todos).
    const efectivos = navegacionJornada ? { ...filtros, jornada: navegacionJornada.vista ?? '' } : filtros
    return partidos
      .filter((p) => coincideFiltros(p, efectivos))
      .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
  }, [partidos, filtros, navegacionJornada])
  // Feature #807: «Ocultar partidos jugados» (marcada al entrar) quita los finalizados.
  const partidosVisibles = useMemo(
    () => (mostrarJugados ? partidosFiltrados : partidosFiltrados.filter((p) => p.estado !== 'finalizado')),
    [partidosFiltrados, mostrarJugados]
  )
  // Feature #799: casilla de posición en todas las filas si alguna la tiene, para que los equipos queden alineados.
  const conPosicion = partidosVisibles.some((p) => p.posicionPropia != null || p.posicionRival != null)

  const filtrosConJornada = [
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
    ...(esAdmin
      ? [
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
      : []),
  ]
  // Con el periodo Jornada, la jornada se elige en `‹ Jornada N ›`, no en el desplegable (feature #807).
  const filtrosBarra = enJornada ? filtrosConJornada.filter((f) => f.id !== 'jornada') : filtrosConJornada

  /**
   * Hueco de acciones de cada fila: «Guardar en calendario» antes de que
   * empiece (feature #807, todos los modos) o, en Admin, «Actualizar
   * resultado» después — nunca los dos a la vez.
   */
  function accionesFila(partido: PartidoAdmin) {
    if (puedeGuardarEnCalendario(partido)) {
      return <GuardarEnCalendario variante="icono" partido={{ ...partido, nombreClub, competicion: partido.competicionEtiqueta }} />
    }
    if (!esAdmin || !actualizarResultadoAccion || !puedeActualizarResultadoPartido(partido, partido.resultadoSincronizable)) return undefined
    const actualizando = actualizandoId === partido.id
    return (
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
    )
  }

  const sinTemporada = (intervalo === 'temporada' || enJornada) && !temporadaNombre

  // Feature #704: Periodo y semana/mes con la misma anatomía que los
  // filtros (rótulo + campo de 44 px con borde), no píldoras.
  const selectorPeriodo = (
    <CampoFilterBar etiqueta="Periodo">
      <select
        aria-label="Periodo"
        value={intervalo}
        onChange={(e) => cambiarIntervalo(e.target.value as IntervaloPartidos)}
        className={CLASE_SELECT_FILTRO}
      >
        {OPCIONES_INTERVALO.map((opcion) => (
          <option key={opcion.id} value={opcion.id}>
            {opcion.etiqueta}
          </option>
        ))}
      </select>
    </CampoFilterBar>
  )

  /**
   * Navegación del periodo mostrado: rótulo («Semana», «Mes», «Jornada» o
   * «Temporada»), «Hoy» y campo (`‹ Semana ›`/`‹ Mes ›`/`‹ Jornada N ›`, o
   * «Temporada X» sin flechas). En escritorio va junto a Periodo en la
   * `FilterBar`; en móvil (feature #810), fuera del panel «Filtros», con el
   * rótulo convertido en el selector de periodo. `null` sin temporada activa
   * (Temporada y Jornada).
   */
  function navegacionPeriodo(): {
    etiqueta: string
    hoy: ((clase: string) => ReactNode) | null
    campo: (fluido: boolean) => ReactNode
  } | null {
    if (navegacion) {
      const unidad = intervalo === 'mes' ? 'Mes' : 'Semana'
      return {
        etiqueta: unidad,
        hoy: (clase) => (
          <Link href={href({})} className={clase}>
            Hoy
          </Link>
        ),
        campo: (fluido) => (
          <SelectorSemanaCuadrante
            rangoTexto={navegacion.rangoTexto}
            hrefAnterior={href({ inicio: navegacion.inicioAnterior })}
            hrefSiguiente={href({ inicio: navegacion.inicioSiguiente })}
            hrefHoy={href({})}
            unidad={unidad}
            variante="campo"
            fluido={fluido}
          />
        ),
      }
    }
    if (!temporadaNombre) return null
    if (navegacionJornada) {
      return {
        etiqueta: 'Jornada',
        hoy: (clase) => (
          <button type="button" onClick={() => cambiarFiltro('jornada', TODOS)} className={clase}>
            Hoy
          </button>
        ),
        campo: (fluido) => (
          <WeekSelector
            rangoTexto={navegacionJornada.vista ? `Jornada ${navegacionJornada.vista}` : 'Sin jornadas'}
            onAnterior={() => navegacionJornada.anterior && cambiarFiltro('jornada', navegacionJornada.anterior)}
            onSiguiente={() => navegacionJornada.siguiente && cambiarFiltro('jornada', navegacionJornada.siguiente)}
            sinAnterior={!navegacionJornada.anterior}
            sinSiguiente={!navegacionJornada.siguiente}
            unidad="Jornada"
            variante="campo"
            fluido={fluido}
          />
        ),
      }
    }
    return {
      etiqueta: 'Temporada',
      hoy: null,
      campo: () => (
        <span className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink">
          <CalendarDays size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <span className="truncate">Temporada {temporadaNombre}</span>
        </span>
      ),
    }
  }

  const periodo = navegacionPeriodo()

  /**
   * Periodo en móvil (feature #810): fuera del panel «Filtros», que solo
   * cuenta y aplica filtros. El rótulo del campo de navegación es el propio
   * selector de periodo («Semana ▾», más visible que un rótulo y sin un
   * desplegable más), con «Hoy» a la derecha y el campo debajo.
   */
  const periodoMovil = (
    <div className="flex flex-col gap-1">
      <div className="flex items-center">
        <span className="relative flex items-center">
          <select
            aria-label="Periodo"
            value={intervalo}
            onChange={(e) => cambiarIntervalo(e.target.value as IntervaloPartidos)}
            className="h-11 cursor-pointer appearance-none bg-transparent pr-6 [field-sizing:content] font-body text-[15px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-club"
          >
            {OPCIONES_INTERVALO.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.etiqueta}
              </option>
            ))}
          </select>
          <ChevronDown size={18} strokeWidth={1.75} className="pointer-events-none absolute right-0 text-club" aria-hidden="true" />
        </span>
        {periodo?.hoy && <span className="ml-auto pl-3">{periodo.hoy('flex h-11 items-center font-body text-sm font-medium text-club hover:underline')}</span>}
      </div>
      {periodo?.campo(true)}
    </div>
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="hidden md:block">
        <FilterBar
          inicio={
            <>
              {selectorPeriodo}
              {periodo && (
                <CampoFilterBar etiqueta={periodo.etiqueta} accion={periodo.hoy?.('font-body text-xs font-medium text-club hover:underline')}>
                  {periodo.campo(false)}
                </CampoFilterBar>
              )}
            </>
          }
          filtros={sinTemporada ? [] : filtrosBarra}
          valores={filtros}
          onCambiar={cambiarFiltro}
          resultados={sinTemporada ? undefined : partidosVisibles.length}
        />
      </div>

      <div className="md:hidden">
        <FiltrosPartidosMovil
          intervalo={intervalo}
          periodo={periodoMovil}
          filtros={sinTemporada ? [] : filtrosConJornada}
          valores={filtros}
          resultados={sinTemporada ? undefined : partidosVisibles.length}
          onAplicar={aplicarFiltros}
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
          <div className="flex flex-wrap items-center gap-x-3 pb-2">
            <CalendarDays size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            <h2 className="font-body text-base font-bold text-ink">Partidos</h2>
            {/* Feature #807: fuera de la barra de filtros, para que no crezca; igual en escritorio y móvil. */}
            {!sinTemporada && partidos.length > 0 && (
              <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 font-body text-sm text-ink">
                <input
                  type="checkbox"
                  checked={!mostrarJugados}
                  onChange={(e) => cambiarJugados(!e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-club"
                />
                Ocultar partidos jugados
              </label>
            )}
          </div>

          {errorActualizar && (
            <p role="alert" className="pb-2 font-body text-sm text-danger">
              {errorActualizar.texto}
              {errorActualizar.enlace && (
                <>
                  {' '}
                  <EnlaceIrATemporada href={errorActualizar.enlace} />
                </>
              )}
            </p>
          )}

          {sinTemporada ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin temporada activa"
              descripcion="No hay ninguna temporada activa de la que mostrar partidos."
            />
          ) : partidos.length === 0 ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin partidos"
              descripcion="No hay partidos en este intervalo."
            />
          ) : partidosFiltrados.length === 0 ? (
            // Feature #758: hay partidos, pero los filtros los ocultan todos.
            // Texto mínimo (no se leen instrucciones) y quitarlos de un clic.
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Demasiados filtros"
              descripcion="No hay partidos con estos filtros."
              primario={{ label: 'Quitar filtros', onClick: () => aplicarFiltros(Object.fromEntries(idsFiltro.map((id) => [id, TODOS]))) }}
            />
          ) : partidosVisibles.length === 0 ? (
            // Feature #807: solo quedan partidos jugados, ocultos por la casilla.
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin partidos pendientes"
              descripcion="Los partidos de este periodo ya se han jugado."
              primario={{ label: 'Mostrar jugados', onClick: () => cambiarJugados(true) }}
            />
          ) : (
            <>
              <ul>
                {partidosVisibles.slice(0, filasVisibles).map((partido) => (
                  <li key={partido.id} className="border-b border-line last:border-b-0">
                    <FilaPartidoModulo
                      partido={partido}
                      onAbrir={() => abrir(partido)}
                      acciones={accionesFila(partido)}
                      huecoAcciones
                      conPosicion={conPosicion}
                    />
                  </li>
                ))}
              </ul>
              {partidosVisibles.length > filasVisibles && (
                <button
                  type="button"
                  onClick={() => setFilasVisibles((n) => n + FILAS_POR_TANDA)}
                  className="mt-3 w-full rounded-lg border border-line py-2 font-body text-sm font-medium text-club hover:bg-marfil"
                >
                  Mostrar más ({partidosVisibles.length - filasVisibles})
                </button>
              )}
            </>
          )}
        </section>

        <PanelClasificacionPartidos
          clasificaciones={clasificaciones}
          equipos={equiposClasificacion}
          equipoFiltrado={filtros.equipo === TODOS ? null : filtros.equipo}
          hrefCompleta={hrefClasificacionCompleta}
        />
      </div>

      {partidoAbierto &&
        (partidoAbierto.estado === 'finalizado' ? (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} pie={pieGestion(partidoAbierto)} />
        ) : (
          <DetalleProximoPartidoModal
            partido={partidoAbierto}
            onCerrar={() => setPartidoAbierto(null)}
            sinAsistencia
            pie={pieGestion(partidoAbierto)}
            conCalendario={puedeGuardarEnCalendario(partidoAbierto)}
            nombreClub={nombreClub}
          />
        ))}

      {partidoGestionado && gestion && (
        <ModalPartido
          partido={partidoGestionado}
          acciones={gestion.acciones}
          equipos={gestion.opciones.equipos}
          entrenadores={gestion.opciones.entrenadores}
          pabellones={gestion.opciones.pabellones}
          onCerrar={() => setPartidoGestionado(null)}
          onGuardado={() => {
            setPartidoGestionado(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
