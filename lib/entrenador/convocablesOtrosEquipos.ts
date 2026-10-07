import { CATEGORIAS } from '@/lib/clasificacionEquipos'

/** Datos de un equipo que deciden la convocatoria puntual entre equipos (feature #630). */
export type EquipoConvocatoria = {
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
}

// Organizador de cada tipo de liga: la vía federativa (autonómica `federado`
// y `nacional`) es una única jerarquía; `ads` y `adultos` van aparte.
const ORGANIZADOR: Record<string, string> = {
  federado: 'federativa',
  nacional: 'federativa',
  ads: 'ads',
  adultos: 'adultos',
}

function nivelCategoria(categoria: string | null): number {
  return CATEGORIAS.findIndex((c) => c.valor === categoria)
}

/**
 * Reglas de la feature #630 para que una deportista de otro equipo del club
 * pueda convocarse puntualmente a un partido. Aquí solo las que dependen de
 * los dos equipos; la de alta activa en la misma temporada la aplica la
 * consulta (`lib/entrenador/convocatoriaPartido.ts`):
 *
 * 1. Mismo organizador (ver `ORGANIZADOR`).
 * 2. Categoría estrictamente inferior según el orden de `CATEGORIAS`
 *    (Benjamín < … < Senior < Primera Nacional < Superliga 2 < Superliga 1).
 * 3. Nunca la misma categoría — Cadete A ↔ Cadete B: las letras son
 *    etiquetas, no niveles (cubierto por "estrictamente").
 * 4. Mismo género. Un partido `mixto` admite cualquier equipo; una deportista
 *    de un equipo `mixto` solo va a partidos `mixto` (no consta su género).
 *
 * Si a cualquiera de los dos equipos le falta un dato, no es convocable.
 */
export function esConvocableEnPartido(partido: EquipoConvocatoria, deportista: EquipoConvocatoria): boolean {
  if (!partido.tipoLiga || !deportista.tipoLiga || !partido.genero || !deportista.genero) return false

  const organizador = ORGANIZADOR[partido.tipoLiga]
  if (!organizador || organizador !== ORGANIZADOR[deportista.tipoLiga]) return false

  const nivelPartido = nivelCategoria(partido.categoria)
  const nivelDeportista = nivelCategoria(deportista.categoria)
  if (nivelPartido < 0 || nivelDeportista < 0 || nivelDeportista >= nivelPartido) return false

  return partido.genero === 'mixto' || partido.genero === deportista.genero
}
