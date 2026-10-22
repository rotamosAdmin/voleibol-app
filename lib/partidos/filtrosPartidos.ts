import { INTERVALO_POR_DEFECTO, type IntervaloPartidos } from './intervaloPartidos'
import type { EntrenadorFiltroPartidos, EquipoFiltroPartidos, PartidoAdmin } from './obtenerPartidosAdmin'
import type { OpcionesGestionPartidos, PartidoEditable } from './gestionPartidos'

export const TODOS = 'todos'

/** Valor del filtro "Entrenador" para los partidos sin responsable (feature #636). */
export const SIN_ENTRENADOR = 'sin-asignar'

export function coincideFiltros(p: PartidoAdmin, filtros: Record<string, string>): boolean {
  return (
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
}): string {
  const { ruta, intervalo, idsFiltro, valores, jugados, cambios } = args
  const params = new URLSearchParams()
  const nuevoIntervalo = cambios.intervalo ?? intervalo
  if (nuevoIntervalo !== INTERVALO_POR_DEFECTO) params.set('intervalo', nuevoIntervalo)
  if (cambios.inicio) params.set('inicio', cambios.inicio)
  for (const id of idsFiltro) if (valores[id] !== TODOS) params.set(id, valores[id])
  if (jugados) params.set('jugados', 'mostrar')
  const query = params.toString()
  return `${ruta}${query ? `?${query}` : ''}`
}

/** Partido tal como lo edita `ModalPartido`, o `null` si no se puede gestionar desde aquí (solo Admin, equipo de `opciones.equipos`). */
export function partidoEditableDe(partido: PartidoAdmin, esAdmin: boolean, opciones: OpcionesGestionPartidos | undefined): PartidoEditable | null {
  if (!esAdmin || !opciones || !partido.edicion || !opciones.equipos.some((e) => e.id === partido.equipoId)) return null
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

export type FiltroPartidos = { id: string; etiqueta: string; opciones: { value: string; label: string }[] }

/** Los filtros del módulo, con «Jornada» incluida; «Entrenador» solo en Admin. Conserva el valor de la URL aunque ya no esté en la lista. */
export function opcionesFiltrosPartidos(args: {
  equipos: EquipoFiltroPartidos[]
  entrenadores: EntrenadorFiltroPartidos[]
  jornadas: string[]
  filtros: Record<string, string>
  esAdmin: boolean
}): FiltroPartidos[] {
  const { equipos, entrenadores, jornadas, filtros, esAdmin } = args
  const opcionesEquipo = [...equipos]
  if (filtros.equipo !== TODOS && !opcionesEquipo.some((e) => e.id === filtros.equipo)) {
    opcionesEquipo.push({ id: filtros.equipo, nombre: 'Equipo seleccionado' })
  }
  const opcionesEntrenador = [...entrenadores]
  if (filtros.entrenador !== TODOS && filtros.entrenador !== SIN_ENTRENADOR && !opcionesEntrenador.some((e) => e.id === filtros.entrenador)) {
    opcionesEntrenador.push({ id: filtros.entrenador, nombre: 'Entrenador seleccionado' })
  }

  return [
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
