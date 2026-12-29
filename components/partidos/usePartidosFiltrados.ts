import { useMemo } from 'react'
import { compararJornadas, jornadaActual, jornadasDePartidos, jornadasVecinas } from '@/lib/partidos/jornadaPartidos'
import { TODOS, coincideFiltros, coincideTipoLiga } from '@/lib/partidos/filtrosPartidos'
import { sinDerbisRepetidos } from '@/lib/competiciones/derbis'
import { partidoJugado } from '@/lib/partidos/resultadoProvisional'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { EquipoFiltroPartidos, PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'

type Args = {
  partidos: PartidoAdmin[]
  equipos: EquipoFiltroPartidos[]
  /** Equipos de las clasificaciones de la columna derecha. */
  equiposClasificacion: { id: string; nombre: string }[]
  filtros: Record<string, string>
  /** Periodo Jornada (feature #807). */
  enJornada: boolean
  /** Feature #807: con `false`, «Ocultar partidos jugados» quita los finalizados y los que tienen resultado provisional (#1110). */
  mostrarJugados: boolean
}

/**
 * Lo que `PartidosExplorer` calcula de los partidos del intervalo con los
 * filtros de la pantalla: jornadas disponibles, navegación del periodo
 * Jornada, lista filtrada y ordenada por fecha, lista visible y equipos de
 * la clasificación de la derecha (que sigue el filtro de tipo de liga,
 * feature #1088).
 */
export function usePartidosFiltrados({ partidos, equipos, equiposClasificacion, filtros, enJornada, mostrarJugados }: Args) {
  const zona = useZonaClub()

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

  const partidosFiltrados = useMemo(() => {
    // Con Jornada y ninguna jornada en la temporada, ningún partido (no todos).
    const efectivos = navegacionJornada ? { ...filtros, jornada: navegacionJornada.vista ?? '' } : filtros
    // Feature #1089: un derbi (dos equipos del club) se ve una sola vez, después de filtrar: con
    // «Equipo» elegido sale desde ese equipo; con «Todos», solo una de sus dos filas.
    return sinDerbisRepetidos(
      partidos.filter((p) => coincideFiltros(p, efectivos)),
      (p) => p.derbiClave
    ).sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
  }, [partidos, filtros, navegacionJornada])

  // Feature #807: «Ocultar partidos jugados» (marcada al entrar) quita los finalizados.
  const partidosVisibles = useMemo(
    () => (mostrarJugados ? partidosFiltrados : partidosFiltrados.filter((p) => !partidoJugado(p))),
    [partidosFiltrados, mostrarJugados]
  )

  // Feature #1088: la clasificación de la derecha sigue el mismo filtro de tipo que la lista.
  const equiposDelPanel = useMemo(() => {
    const tipoPorEquipo = new Map(equipos.map((e) => [e.id, e.tipoLiga]))
    return equiposClasificacion.filter((e) => coincideTipoLiga(tipoPorEquipo.get(e.id), filtros))
  }, [equipos, equiposClasificacion, filtros])

  return { jornadas, navegacionJornada, partidosFiltrados, partidosVisibles, equiposDelPanel }
}
