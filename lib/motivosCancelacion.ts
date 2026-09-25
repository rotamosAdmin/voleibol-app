export const MOTIVOS_CANCELACION = [
  { valor: 'ausencia_entrenador', etiqueta: 'Ausencia entrenador' },
  { valor: 'faltan_jugadores', etiqueta: 'Faltan deportistas' },
  { valor: 'problema_pabellon', etiqueta: 'Problema pabellón' },
  { valor: 'climatologia_adversa', etiqueta: 'Climatología adversa' },
  { valor: 'material_insuficiente', etiqueta: 'Material insuficiente' },
  { valor: 'otros', etiqueta: 'Otros' },
] as const

export function etiquetaMotivoCancelacion(valor: string | null): string {
  return MOTIVOS_CANCELACION.find((m) => m.valor === valor)?.etiqueta ?? '—'
}
