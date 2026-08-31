// El "valor" de cada día es el que usa Postgres/JavaScript internamente
// (0 = domingo ... 6 = sábado) — eso NO cambia. Lo único que cambiamos es
// el ORDEN en que se muestran en pantalla, para que empiece en lunes.
export const DIAS_SEMANA = [
  { valor: 1, etiqueta: 'Lunes' },
  { valor: 2, etiqueta: 'Martes' },
  { valor: 3, etiqueta: 'Miércoles' },
  { valor: 4, etiqueta: 'Jueves' },
  { valor: 5, etiqueta: 'Viernes' },
  { valor: 6, etiqueta: 'Sábado' },
  { valor: 0, etiqueta: 'Domingo' },
] as const

export function nombreDia(valor: number): string {
  return DIAS_SEMANA.find((d) => d.valor === valor)?.etiqueta ?? '—'
}
