export const TIPOS_LIGA = [
  { valor: 'federado', etiqueta: 'Federado' },
  { valor: 'ads', etiqueta: 'ADS' },
  { valor: 'nacional', etiqueta: 'Nacional' },
  { valor: 'adultos', etiqueta: 'Adultos' },
] as const

export const CATEGORIAS = [
  { valor: 'alevin', etiqueta: 'Alevín' },
  { valor: 'infantil', etiqueta: 'Infantil' },
  { valor: 'cadete', etiqueta: 'Cadete' },
  { valor: 'juvenil', etiqueta: 'Juvenil' },
  { valor: 'junior', etiqueta: 'Junior' },
  { valor: 'senior', etiqueta: 'Senior' },
  { valor: 'superliga2', etiqueta: 'Super Liga 2' },
] as const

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

// Un color distinto por tipo de liga, para las etiquetas de colores que
// se ven en el cuadrante, la lista de equipos, etc.
export function claseTipoLiga(valor: string | null): string {
  switch (valor) {
    case 'federado': return 'bg-blue-50 text-blue-700'
    case 'ads': return 'bg-amber-50 text-amber-700'
    case 'nacional': return 'bg-purple-50 text-purple-700'
    case 'adultos': return 'bg-slate-100 text-slate-700'
    default: return 'bg-gray-100 text-gray-600'
  }
}

// Colores de TrainingCard/WeekGridDesktop/WeekGridMobile (docs/DESIGN.md
// §10-11) por tipo de liga — siempre tokens de lib/design/colors.ts, nunca
// un hex suelto. `fondo` tiñe la tarjeta entera y debe quedar totalmente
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

export function etiquetaTipoBalon(tipoBalon: string | null): string {
  return tipoBalon === 'v5000' ? 'V5000' : 'V4000'
}
