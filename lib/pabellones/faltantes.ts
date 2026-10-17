import { TIPOS_BALON, type BalonesAsignados } from './tiposBalon'

export type CanchaConDisponibles = {
  id: string
  nombre: string
  /** Cantidad esperada por tipo; un tipo sin configurar no aparece. */
  balones: BalonesAsignados
  /** Asignados menos lo perdido en entrenamientos y partidos, por tipo. */
  disponibles: Partial<Record<string, number>>
}

export type FaltanteCancha = {
  canchaId: string
  canchaNombre: string
  tipo: string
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
 * debajo de los asignados. Un tipo sin configurar o con cantidad esperada 0
 * no se vigila (feature #846): no puede faltar lo que no se espera.
 */
export function faltantesDeCancha(cancha: CanchaConDisponibles): FaltanteCancha[] {
  return TIPOS_BALON.flatMap((t) => {
    const asignados = cancha.balones[t.id]
    if (asignados === undefined || asignados === 0) return []
    const disponibles = cancha.disponibles[t.id] ?? asignados
    if (disponibles >= asignados) return []
    return [{ canchaId: cancha.id, canchaNombre: cancha.nombre, tipo: t.etiqueta, asignados, disponibles, faltan: asignados - disponibles }]
  })
}

export function resumenFaltantesPabellon(canchas: CanchaConDisponibles[]): ResumenFaltantes {
  const faltantes = canchas.flatMap(faltantesDeCancha)
  return {
    faltantes,
    canchasAfectadas: new Set(faltantes.map((f) => f.canchaId)).size,
    balonesFaltantes: faltantes.reduce((total, f) => total + f.faltan, 0),
  }
}
