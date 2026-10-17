export type CanchaConDisponibles = {
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
}

export type FaltanteCancha = {
  canchaId: string
  canchaNombre: string
  tipo: 'V4000' | 'V5000'
  asignados: number
  disponibles: number
  faltan: number
}

export type ResumenFaltantes = {
  faltantes: FaltanteCancha[]
  canchasAfectadas: number
  balonesFaltantes: number
}

/**
 * Faltantes de balones de una cancha: un tipo falta cuando sus disponibles
 * (asignados menos lo perdido en entrenamientos y partidos) quedan por
 * debajo de los asignados — mismo criterio que `FilaCancha` (`pocosV4000`/
 * `pocosV5000`), para que el aviso de la lista y el detalle no discrepen.
 */
export function faltantesDeCancha(cancha: CanchaConDisponibles): FaltanteCancha[] {
  const tipos = [
    { tipo: 'V4000' as const, asignados: cancha.balones_v4000, disponibles: cancha.disponiblesV4000 },
    { tipo: 'V5000' as const, asignados: cancha.balones_v5000, disponibles: cancha.disponiblesV5000 },
  ]
  return tipos
    .filter((t) => t.disponibles < t.asignados)
    .map((t) => ({
      canchaId: cancha.id,
      canchaNombre: cancha.nombre,
      ...t,
      faltan: t.asignados - t.disponibles,
    }))
}

export function resumenFaltantesPabellon(canchas: CanchaConDisponibles[]): ResumenFaltantes {
  const faltantes = canchas.flatMap(faltantesDeCancha)
  return {
    faltantes,
    canchasAfectadas: new Set(faltantes.map((f) => f.canchaId)).size,
    balonesFaltantes: faltantes.reduce((total, f) => total + f.faltan, 0),
  }
}
