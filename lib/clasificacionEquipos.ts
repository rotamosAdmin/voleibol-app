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

// Los equipos de liga Nacional usan balones V5000; el resto, V4000.
// Es automático — nadie lo elige a mano.
export function tipoBalonDeEquipo(tipoLiga: string | null): 'v4000' | 'v5000' {
  return tipoLiga === 'nacional' ? 'v5000' : 'v4000'
}

export function etiquetaTipoBalon(tipoBalon: string | null): string {
  return tipoBalon === 'v5000' ? 'V5000' : 'V4000'
}
