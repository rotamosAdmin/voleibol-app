/**
 * supabase-js, sin los tipos generados de la base, tipa cualquier relación
 * embebida (`select('..., eventos(...)')`) como un array, aunque una
 * relación muchos-a-uno (sesión → evento, usuario → persona) llegue en
 * realidad como un único objeto. Esto la retipa con su forma real, en lugar
 * de un `as any` (techdebt #760).
 */
export function relacionUna<T>(valor: unknown): T | null {
  return (valor ?? null) as T | null
}
