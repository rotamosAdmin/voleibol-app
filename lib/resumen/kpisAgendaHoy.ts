import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'

export type KpisAgendaHoy = {
  entrenamientos: number
  partidos: number
  pabellones: number
}

// Mismo criterio que el resto de normalizadores de texto de la app
// (`posiblesDuplicados.ts`, adaptadores FMVB/RFEVB): sin tildes, mayúsculas
// ni espacios repetidos.
function normalizarLugar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * KPIs "Actividad hoy" y "Pabellones utilizados hoy" del Resumen de
 * Administración, derivados de la agenda de `obtenerAgendaHoy` (issue #385).
 * Lo cancelado no cuenta como actividad.
 *
 * Bugfix #730: entrenamientos y partidos se cuentan por separado (antes el
 * total de la agenda, partidos y cancelados incluidos, salía como
 * "Entrenamientos hoy"), y un pabellón se identifica por su `pabellonId` o,
 * en un partido local sincronizado sin cancha propia, por su `lugarLocal`
 * normalizado — antes esos partidos no contaban y un día solo de partidos
 * daba 0. Un visitante no trae ninguno de los dos y no cuenta.
 */
export function calcularKpisAgendaHoy(entradas: AgendaHoyEntrada[]): KpisAgendaHoy {
  const activas = entradas.filter((e) => e.tipo !== 'cancelado')
  const pabellones = new Set<string>()
  for (const e of activas) {
    if (e.pabellonId) pabellones.add(`id:${e.pabellonId}`)
    else if (e.lugarLocal) pabellones.add(`lugar:${normalizarLugar(e.lugarLocal)}`)
  }

  return {
    entrenamientos: activas.filter((e) => e.tipo === 'entrenamiento').length,
    partidos: activas.filter((e) => e.tipo === 'partido').length,
    pabellones: pabellones.size,
  }
}
