export const TIPOS_LIGA = [
  { valor: 'federado', etiqueta: 'Federado' },
  { valor: 'ads', etiqueta: 'ADS' },
  { valor: 'nacional', etiqueta: 'Nacional' },
  { valor: 'adultos', etiqueta: 'Adultos' },
] as const

// En orden de jerarquía, de menor a mayor (feature #630): la vía
// autonómica y, por encima, la nacional — `lib/entrenador/convocablesOtrosEquipos.ts`
// usa este orden para decidir qué categorías son inferiores a otras.
export const CATEGORIAS = [
  { valor: 'benjamin', etiqueta: 'Benjamín' },
  { valor: 'alevin', etiqueta: 'Alevín' },
  { valor: 'infantil', etiqueta: 'Infantil' },
  { valor: 'cadete', etiqueta: 'Cadete' },
  { valor: 'juvenil', etiqueta: 'Juvenil' },
  { valor: 'junior', etiqueta: 'Junior' },
  { valor: 'senior', etiqueta: 'Senior' },
  { valor: 'primera_nacional', etiqueta: 'Primera Nacional' },
  { valor: 'superliga2', etiqueta: 'Super Liga 2' },
  { valor: 'superliga1', etiqueta: 'Super Liga 1' },
] as const

// Nombres de competición de los proveedores que no coinciden con el `valor`
// de ninguna categoría una vez quitados espacios y género (feature #630): la
// máxima categoría nacional es "SUPERLIGA FEMENINA" a secas, sin número.
const ALIAS_CATEGORIA: Record<string, string> = {
  superliga: 'superliga1',
  primeradivisionnacional: 'primera_nacional',
}

/**
 * Categoría del catálogo a partir del nombre de competición de un proveedor
 * ya normalizado (sin acentos, en minúsculas, sin género ni espacios — ver
 * `normalizarCategoria` de FMVBAdapter/RFEVBAdapter). Los `valor` con guion
 * bajo (`primera_nacional`) se comparan sin él. `null` si no hay ninguna.
 */
export function categoriaDeClave(clave: string): string | null {
  return ALIAS_CATEGORIA[clave] ?? CATEGORIAS.find((c) => c.valor.replace(/_/g, '') === clave)?.valor ?? null
}

export const GENEROS = [
  { valor: 'masculino', etiqueta: 'Masculino' },
  { valor: 'femenino', etiqueta: 'Femenino' },
  { valor: 'mixto', etiqueta: 'Mixto' },
] as const

export function etiquetaDe<T extends { valor: string; etiqueta: string }>(
  lista: readonly T[],
  valor: string | null
): string {
  return lista.find((item) => item.valor === valor)?.etiqueta ?? '—'
}

export type PartidoConTipoDeCompeticion = { tipoLiga: string | null; tipoCompeticion?: string | null }

/**
 * Etiqueta del badge de tipo de un partido (issue #538): si está enlazado a
 * una competición sincronizada con tipo propio (FMVB "Federadas"/"Copa CAM",
 * RFEVB "Competiciones Nacionales"...) se usa ese tipo en vez del tipo de
 * liga genérico del equipo — antes, un mismo equipo en dos competiciones
 * distintas mostraba la misma etiqueta ("Federado") en ambas, sin forma de
 * distinguirlas. Sin ese dato (partido manual/amistoso, o proveedor sin el
 * concepto), se mantiene el criterio anterior (`etiquetaDe(TIPOS_LIGA, ...)`).
 * El color del badge sigue viniendo de `claseTipoLiga(tipoLiga)` en ambos
 * casos — no hay paleta para tipos de competición arbitrarios.
 */
export function etiquetaTipoPartido(partido: PartidoConTipoDeCompeticion): string {
  return partido.tipoCompeticion || etiquetaDe(TIPOS_LIGA, partido.tipoLiga)
}

/** Clave de agrupación equivalente a `etiquetaTipoPartido` (issue #538), para las pestañas de `DetalleCalendarioPartidosModal` — `null` si el partido no tiene ninguno de los dos datos. */
export function claveTipoPartido(partido: PartidoConTipoDeCompeticion): string | null {
  return partido.tipoCompeticion || partido.tipoLiga
}

// Un color distinto por tipo de liga, para las etiquetas de colores que
// se ven en el cuadrante, la lista de equipos, etc. Mismo mapeo de tono
// que coloresTipoLiga() más abajo (techdebt #405: antes usaba clases
// Tailwind arbitrarias — bg-blue-50, bg-purple-50, bg-slate-100... —
// prohibidas por CLAUDE.md; ahora reutiliza los tokens reales con el
// patrón `bg-X/10 text-X` de StatusBadge).
export function claseTipoLiga(valor: string | null): string {
  switch (valor) {
    case 'federado': return 'bg-info/10 text-info'
    case 'ads': return 'bg-competicion/20 text-ink'
    case 'nacional': return 'bg-danger/10 text-danger'
    case 'adultos': return 'bg-ink/10 text-ink'
    default: return 'bg-line/40 text-text-secondary'
  }
}

// Colores de TrainingCard/WeekGridDesktop/WeekGridMobile (docs/DESIGN.md
// §10-11) por tipo de liga — siempre tokens de @theme (app/globals.css),
// nunca un hex suelto. `fondo` tiñe la tarjeta entera y debe quedar totalmente
// OPACO (issue #203, comprobación manual: con un `bg-*/10` de Tailwind, que
// es alfa (translúcido) por definición, se veían las líneas de hora del
// cuadrante por detrás de la tarjeta) — de ahí `color-mix()` contra
// `--color-surface` en vez de un `bg-*` con modificador de opacidad; es un
// valor CSS para usar en `style`, no una clase de Tailwind. `borde` es la
// franja lateral de 4px, más saturada que el fondo (clase `border-l-*`,
// ya opaca sin más). `solido` es el punto de la leyenda. Distinto de
// claseTipoLiga() (fondo suave + texto para el badge de las pantallas de
// equipos, que no usan esta paleta).
//
// Nunca dos verdes entre sí — club y lima, aun siendo tokens distintos,
// se ven casi iguales una vez aclarados a fondo de tarjeta, y además el
// verde ya lo usa toda la cabecera/marca de la app, así que una tarjeta
// verde no destaca del resto de la interfaz (issue #203, comprobación
// manual). Con solo 4 tipos de liga que diferenciar, se usan los 4 tonos
// realmente distintos entre sí de la paleta: azul, amarillo, rojo y un
// neutro oscuro — ninguno es verde.
export function coloresTipoLiga(valor: string | null): { fondo: string; borde: string; solido: string } {
  switch (valor) {
    case 'federado':
      return { fondo: 'color-mix(in srgb, var(--color-info) 16%, var(--color-surface))', borde: 'border-l-info', solido: 'bg-info' }
    case 'ads':
      return { fondo: 'color-mix(in srgb, var(--color-competicion) 24%, var(--color-surface))', borde: 'border-l-competicion', solido: 'bg-competicion' }
    case 'nacional':
      return { fondo: 'color-mix(in srgb, var(--color-danger) 14%, var(--color-surface))', borde: 'border-l-danger', solido: 'bg-danger' }
    case 'adultos':
      return { fondo: 'color-mix(in srgb, var(--color-ink) 10%, var(--color-surface))', borde: 'border-l-ink', solido: 'bg-ink' }
    default:
      return { fondo: 'color-mix(in srgb, var(--color-line) 35%, var(--color-surface))', borde: 'border-l-line', solido: 'bg-line' }
  }
}

// Los equipos de liga Nacional usan balones V5000; el resto, V4000.
// Es automático — nadie lo elige a mano.
export function tipoBalonDeEquipo(tipoLiga: string | null): 'v4000' | 'v5000' {
  return tipoLiga === 'nacional' ? 'v5000' : 'v4000'
}
