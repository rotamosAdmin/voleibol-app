export type PabellonParaCasar = { id: string; nombre: string; direccion: string | null }

/**
 * Misma normalización que `lugar_partido_normalizado()` (feature #756): sin
 * tildes, en minúsculas y sin espacios ni signos, conservando los dígitos.
 */
export function normalizarLugar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Feature #841: pabellón del club donde se juega un partido sincronizado, a
 * partir del `lugar` que trae el proveedor ("pabellón, dirección", ver los
 * adaptadores). Casa si el lugar contiene el nombre o la dirección de un
 * pabellón del club; si casan varios, gana el de nombre/dirección más largo
 * y, si aun así hay empate, no se elige ninguno — no se inventa nada.
 */
export function casarPabellonClub(lugar: string | null | undefined, pabellones: PabellonParaCasar[]): string | null {
  const lugarNormalizado = normalizarLugar(lugar)
  if (!lugarNormalizado) return null

  const candidatos: { id: string; longitud: number }[] = []
  for (const pabellon of pabellones) {
    const claves = [normalizarLugar(pabellon.nombre), normalizarLugar(pabellon.direccion)].filter((c) => c.length > 0)
    const longitudes = claves.filter((c) => lugarNormalizado.includes(c)).map((c) => c.length)
    if (longitudes.length > 0) candidatos.push({ id: pabellon.id, longitud: Math.max(...longitudes) })
  }
  if (candidatos.length === 0) return null

  const mayor = Math.max(...candidatos.map((c) => c.longitud))
  const ganadores = candidatos.filter((c) => c.longitud === mayor)
  return ganadores.length === 1 ? ganadores[0].id : null
}
