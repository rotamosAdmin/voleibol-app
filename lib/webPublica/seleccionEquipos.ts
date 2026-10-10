/**
 * Elección de equipos de la web pública (feature #728): todo el club o unos
 * equipos concretos, recordada en ese navegador (`localStorage`, una clave
 * por club) para no volver a preguntar en cada visita.
 *
 * `localStorage` puede no estar disponible (modo privado, almacenamiento
 * bloqueado): leer devuelve `null` y guardar no hace nada, así que la web
 * sigue funcionando y pregunta en cada visita.
 */
export type SeleccionEquipos = { modo: 'club' } | { modo: 'equipos'; ids: string[] }

export function claveSeleccionEquipos(slug: string): string {
  return `rotamos:equipos:${slug}`
}

/**
 * Elección guardada, sin los equipos que ya no existen (cambio de
 * temporada). `null` si no hay ninguna válida: hay que preguntar.
 */
export function leerSeleccionEquipos(slug: string, idsValidos: string[]): SeleccionEquipos | null {
  let guardada: unknown
  try {
    const texto = window.localStorage.getItem(claveSeleccionEquipos(slug))
    guardada = texto ? JSON.parse(texto) : null
  } catch {
    return null
  }
  if (!guardada || typeof guardada !== 'object') return null
  const s = guardada as { modo?: unknown; ids?: unknown }
  if (s.modo === 'club') return { modo: 'club' }
  if (s.modo !== 'equipos' || !Array.isArray(s.ids)) return null
  const ids = s.ids.filter((id): id is string => typeof id === 'string' && idsValidos.includes(id))
  return ids.length > 0 ? { modo: 'equipos', ids } : null
}

export function guardarSeleccionEquipos(slug: string, seleccion: SeleccionEquipos): void {
  try {
    window.localStorage.setItem(claveSeleccionEquipos(slug), JSON.stringify(seleccion))
  } catch {
    // Sin almacenamiento: se aplica igual en esta visita.
  }
}

/** Ids de los equipos visibles con esa elección (todos, con "todo el club"). */
export function idsVisibles(seleccion: SeleccionEquipos | null, todos: string[]): string[] {
  return seleccion?.modo === 'equipos' ? todos.filter((id) => seleccion.ids.includes(id)) : todos
}
