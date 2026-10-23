import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { lunesDeLaSemana, ocupaCancha } from '@/lib/calendario/construirSemanaCuadrante'
import type { CanchaCuadrante } from '@/lib/calendario/tiposSemanaCuadrante'

/** Parámetros de la URL de los cuadrantes (Admin y Entrenador). */
export type ParametrosUrlCuadrante = { inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }

export type FiltrosCuadrante = {
  pabellon: string
  cancha: string
  entrenador: string
  mostrarPartidos: boolean
}

/** Lo que el filtro necesita de una entrada del cuadrante, sea recurrente, puntual o partido. */
type EntradaFiltrable = { cancha?: CanchaCuadrante | null; entrenadorId?: string | null }

/**
 * La semana que pide la URL (`?inicio=`, o la de hoy en la zona del club) y sus
 * 7 días. La comparten los cuadrantes y los calendarios de Deportista y
 * Familia: una sola cuenta de «qué semana es» y de la zona del club.
 */
export async function semanaSolicitada(inicio?: string) {
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = inicio || lunesDeLaSemana(hoy)
  return {
    zona,
    hoy,
    inicioSemana,
    finSemana: sumarDias(inicioSemana, 6),
    diasDeLaSemana: Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i)),
  }
}

/**
 * Los filtros de la URL y el sufijo que los conserva al cambiar de semana. Los
 * entrenamientos recurrentes no se planifican en fin de semana, así que un
 * sábado o domingo sin nada que mostrar se oculta salvo con «Mostrar partidos».
 */
export function filtrosDeCuadrante(sp: ParametrosUrlCuadrante): { filtros: FiltrosCuadrante; sufijo: string } {
  const filtros: FiltrosCuadrante = {
    pabellon: sp.pabellon || '',
    cancha: sp.cancha || '',
    entrenador: sp.entrenador || '',
    mostrarPartidos: sp.partidos === '1',
  }
  const sufijo =
    (filtros.pabellon ? `&pabellon=${filtros.pabellon}` : '') +
    (filtros.cancha ? `&cancha=${filtros.cancha}` : '') +
    (filtros.entrenador ? `&entrenador=${filtros.entrenador}` : '') +
    (filtros.mostrarPartidos ? '&partidos=1' : '')
  return { filtros, sufijo }
}

/** Deja las entradas que cumplen los filtros de pabellón, cancha (un partido ocupa varias) y entrenador. */
export function filtrarEntradasCuadrante<E extends EntradaFiltrable>(entradas: E[], filtros: FiltrosCuadrante): E[] {
  return entradas.filter((e) => {
    if (filtros.pabellon && e.cancha?.pabellones?.id !== filtros.pabellon) return false
    if (filtros.cancha && !ocupaCancha(e.cancha, filtros.cancha)) return false
    if (filtros.entrenador && e.entrenadorId !== filtros.entrenador) return false
    return true
  })
}
