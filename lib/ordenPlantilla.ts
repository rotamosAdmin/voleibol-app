// Ordenación de la plantilla de un equipo (feature #640) por dorsal, nombre
// o fecha de alta — compartida por la ficha del equipo de Administración
// (`DeportistasEquipo`, vía `DataTable#ordenExterno`) y el detalle "Mi
// equipo" de Deportista/Entrenador (`DetalleMiEquipoModal`). Se ordena
// pulsando el criterio, mismo ciclo que las cabeceras de `DataTable`:
// ascendente → descendente → orden por defecto.

export const CRITERIOS_PLANTILLA = [
  { id: 'dorsal', etiqueta: 'Dorsal' },
  { id: 'nombre', etiqueta: 'Nombre' },
  { id: 'fechaAlta', etiqueta: 'Alta' },
] as const

export type CriterioPlantilla = (typeof CRITERIOS_PLANTILLA)[number]['id']

export type OrdenPlantilla = { criterio: CriterioPlantilla; direccion: 'asc' | 'desc' }

/** Lo que hace falta de cada fila para ordenarla. `fechaAlta` es "YYYY-MM-DD". */
export type DatosOrdenPlantilla = { nombre: string; dorsal: number | null; fechaAlta: string }

export function esCriterioPlantilla(valor: string): valor is CriterioPlantilla {
  return CRITERIOS_PLANTILLA.some((c) => c.id === valor)
}

export function siguienteOrdenPlantilla(actual: OrdenPlantilla | null, criterio: CriterioPlantilla): OrdenPlantilla | null {
  if (actual?.criterio !== criterio) return { criterio, direccion: 'asc' }
  if (actual.direccion === 'asc') return { criterio, direccion: 'desc' }
  return null
}

function compararNombre(a: DatosOrdenPlantilla, b: DatosOrdenPlantilla): number {
  return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
}

/**
 * Devuelve una copia ordenada. Los deportistas sin dorsal van siempre al
 * final, también en orden descendente; a igualdad, por nombre. Sin orden
 * elegido, se usa `porDefecto` ascendente.
 */
export function ordenarPlantilla<T>(
  filas: T[],
  orden: OrdenPlantilla | null,
  datos: (fila: T) => DatosOrdenPlantilla,
  porDefecto: CriterioPlantilla
): T[] {
  const { criterio, direccion } = orden ?? { criterio: porDefecto, direccion: 'asc' as const }
  const factor = direccion === 'asc' ? 1 : -1

  return [...filas].sort((filaA, filaB) => {
    const a = datos(filaA)
    const b = datos(filaB)
    let resultado = 0
    if (criterio === 'dorsal') {
      if (a.dorsal === null || b.dorsal === null) {
        if (a.dorsal !== b.dorsal) return a.dorsal === null ? 1 : -1
      } else {
        resultado = (a.dorsal - b.dorsal) * factor
      }
    } else if (criterio === 'nombre') {
      resultado = compararNombre(a, b) * factor
    } else {
      resultado = a.fechaAlta.localeCompare(b.fechaAlta) * factor
    }
    return resultado !== 0 ? resultado : compararNombre(a, b)
  })
}
