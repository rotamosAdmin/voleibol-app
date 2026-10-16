/**
 * Feature #833: un partido entre dos equipos del club en una liga se
 * sincroniza como dos filas de `partidos`, una por equipo (calendario,
 * convocatoria y asistencia de cada uno), con el mismo `external_id` (el id
 * del partido de la liga) en la competición de cada equipo. En las vistas
 * generales (Partidos de Admin/Entrenador y Hoy) debe verse una sola vez: se
 * queda la de menor id de las que ya estén cargadas — así un entrenador de
 * uno solo de los equipos sigue viendo el derbi en su ámbito.
 *
 * `derbi_clave` la calcula la consulta: `proveedor:external_id` en
 * competiciones de adaptador `liga`, `null` en el resto.
 */
export const SQL_DERBI_CLAVE = `case when pc.adaptador = 'liga' then c.proveedor_id::text || ':' || p.external_id end as derbi_clave`

export function sinDerbisRepetidos<T extends { id: string; derbi_clave: string | null }>(filas: T[]): T[] {
  const elegida = new Map<string, T>()
  for (const fila of filas) {
    if (!fila.derbi_clave) continue
    const actual = elegida.get(fila.derbi_clave)
    if (!actual || fila.id < actual.id) elegida.set(fila.derbi_clave, fila)
  }
  return filas.filter((fila) => !fila.derbi_clave || elegida.get(fila.derbi_clave) === fila)
}
