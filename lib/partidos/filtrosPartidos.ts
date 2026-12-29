import { INTERVALO_POR_DEFECTO, type IntervaloPartidos } from './intervaloPartidos'
import type { EntrenadorFiltroPartidos, EquipoFiltroPartidos, PartidoAdmin } from './obtenerPartidosAdmin'
import type { OpcionesGestionPartidos, PartidoEditable } from './gestionPartidos'
import { validarResultadoManual, type DatosResultadoManual } from './resultadoManual'
import { TIPOS_LIGA } from '@/lib/clasificacionEquipos'

export const TODOS = 'todos'

/** Valor del filtro "Entrenador" para los partidos sin responsable (feature #636). */
export const SIN_ENTRENADOR = 'sin-asignar'

/** Tipos de liga marcados de entrada (feature #1088): los partidos de ADS quedan ocultos hasta que se marcan. */
export const TIPOS_LIGA_POR_DEFECTO: readonly string[] = ['federado', 'nacional']

/** Tipos de liga de los equipos de la lista, en el orden de `TIPOS_LIGA`: las opciones del filtro «Tipo de liga». */
export function tiposLigaDisponibles(equipos: readonly EquipoFiltroPartidos[]): string[] {
  const presentes = new Set(equipos.map((e) => e.tipoLiga))
  return TIPOS_LIGA.map((t) => t.valor).filter((valor) => presentes.has(valor))
}

/** Selección de entrada: Federado y Nacional; si el club no tiene ninguno de los dos, todos los tipos (nunca una lista vacía). */
export function tiposLigaPorDefecto(disponibles: readonly string[]): string[] {
  const marcados = disponibles.filter((t) => TIPOS_LIGA_POR_DEFECTO.includes(t))
  return marcados.length > 0 ? marcados : [...disponibles]
}

/** Selección que representa el parámetro `tipo` de la URL (lista separada por comas); sin él o sin ningún tipo válido, la de entrada. */
export function tiposLigaDeUrl(valor: string | undefined, disponibles: readonly string[]): string[] {
  const pedidos = (valor ?? '').split(',')
  const marcados = disponibles.filter((t) => pedidos.includes(t))
  return marcados.length > 0 ? marcados : tiposLigaPorDefecto(disponibles)
}

/**
 * Si un equipo (y sus partidos y su clasificación) pasa el filtro de tipo de
 * liga (feature #1088). `filtros.tipo` es la lista de tipos marcados separada
 * por comas; sin él (el filtro no se ofrece) no se filtra por tipo. Un equipo
 * sin tipo se ve siempre, y elegir un equipo concreto prevalece sobre el tipo.
 */
export function coincideTipoLiga(tipoLiga: string | null | undefined, filtros: Record<string, string>): boolean {
  return filtros.equipo !== TODOS || filtros.tipo === undefined || !tipoLiga || filtros.tipo.split(',').includes(tipoLiga)
}

export function coincideFiltros(p: PartidoAdmin, filtros: Record<string, string>): boolean {
  return (
    coincideTipoLiga(p.tipoLiga, filtros) &&
    (filtros.equipo === TODOS || p.equipoId === filtros.equipo) &&
    (filtros.jornada === TODOS || p.jornada === filtros.jornada) &&
    (filtros.sede === TODOS || p.esLocal === (filtros.sede === 'local')) &&
    (filtros.entrenador === TODOS || (p.entrenadorId ?? SIN_ENTRENADOR) === filtros.entrenador)
  )
}

/** Enlace de la pantalla con el intervalo, el inicio, los filtros y «mostrar jugados» en la URL. */
export function hrefPartidos(args: {
  ruta: string
  intervalo: IntervaloPartidos
  idsFiltro: readonly string[]
  valores: Record<string, string>
  jugados: boolean
  cambios: { intervalo?: IntervaloPartidos; inicio?: string | null }
  /** Valor de un filtro que no se escribe en la URL por ser el de entrada (`tipo`, feature #1088); el resto, `TODOS`. */
  omitidos?: Record<string, string>
}): string {
  const { ruta, intervalo, idsFiltro, valores, jugados, cambios, omitidos = {} } = args
  const params = new URLSearchParams()
  const nuevoIntervalo = cambios.intervalo ?? intervalo
  if (nuevoIntervalo !== INTERVALO_POR_DEFECTO) params.set('intervalo', nuevoIntervalo)
  if (cambios.inicio) params.set('inicio', cambios.inicio)
  for (const id of idsFiltro) if (valores[id] !== undefined && valores[id] !== (omitidos[id] ?? TODOS)) params.set(id, valores[id])
  if (jugados) params.set('jugados', 'mostrar')
  const query = params.toString()
  return `${ruta}${query ? `?${query}` : ''}`
}

/** El resultado del marcador en directo para «Gestionar partido», si el partido no espera el de una federación y se podría guardar (un empate, no). */
function resultadoPropuesto(partido: PartidoAdmin): DatosResultadoManual | null {
  if (!partido.resultadoProvisional || partido.origen === 'sincronizado') return null
  const datos = { setsFavor: partido.setsFavor!, setsContra: partido.setsContra!, parciales: partido.detalleSets ?? [] }
  return validarResultadoManual(datos, partido.edicion?.setsPorPartido ?? null) === null ? datos : null
}

/** Partido tal como lo edita `ModalPartido`, o `null` si no se puede gestionar desde aquí (solo Admin, equipo de `opciones.equipos`). */
export function partidoEditableDe(partido: PartidoAdmin, esAdmin: boolean, opciones: OpcionesGestionPartidos | undefined): PartidoEditable | null {
  if (!esAdmin || !opciones || !partido.edicion || !opciones.equipos.some((e) => e.id === partido.equipoId)) return null
  // Feature #1110: el provisional no es el resultado del partido, solo una propuesta.
  const provisional = !!partido.resultadoProvisional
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
    setsFavor: provisional ? null : partido.setsFavor,
    setsContra: provisional ? null : partido.setsContra,
    detalleSets: provisional ? null : partido.detalleSets,
    resultadoPropuesto: resultadoPropuesto(partido),
    setsPorPartido: partido.edicion.setsPorPartido,
    resultadoManual: partido.resultadoManual ?? false,
    sincronizado: partido.origen === 'sincronizado',
  }
}

export type FiltroPartidos = {
  id: string
  etiqueta: string
  opciones: { value: string; label: string }[]
  /** Selección múltiple (feature #1088): su valor es la lista de opciones marcadas separada por comas. */
  multiple?: boolean
}

/** Los filtros del módulo, con «Jornada» incluida; «Entrenador» solo en Admin. Conserva el valor de la URL aunque ya no esté en la lista. */
export function opcionesFiltrosPartidos(args: {
  equipos: EquipoFiltroPartidos[]
  entrenadores: EntrenadorFiltroPartidos[]
  jornadas: string[]
  filtros: Record<string, string>
  esAdmin: boolean
}): FiltroPartidos[] {
  const { equipos, entrenadores, jornadas, filtros, esAdmin } = args
  const tipos = tiposLigaDisponibles(equipos)
  const opcionesEquipo = [...equipos]
  if (filtros.equipo !== TODOS && !opcionesEquipo.some((e) => e.id === filtros.equipo)) {
    opcionesEquipo.push({ id: filtros.equipo, nombre: 'Equipo seleccionado', tipoLiga: null })
  }
  const opcionesEntrenador = [...entrenadores]
  if (filtros.entrenador !== TODOS && filtros.entrenador !== SIN_ENTRENADOR && !opcionesEntrenador.some((e) => e.id === filtros.entrenador)) {
    opcionesEntrenador.push({ id: filtros.entrenador, nombre: 'Entrenador seleccionado' })
  }

  return [
    // Primero, antes de Equipo; con un solo tipo de liga no hay nada que elegir (feature #1088).
    ...(tipos.length > 1
      ? [
          {
            id: 'tipo',
            etiqueta: 'Tipo de liga',
            multiple: true,
            opciones: tipos.map((valor) => ({ value: valor, label: TIPOS_LIGA.find((t) => t.valor === valor)?.etiqueta ?? valor })),
          },
        ]
      : []),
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
}
