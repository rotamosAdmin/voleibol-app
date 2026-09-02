export const MOTIVOS_DESHACER_CANCELACION = [
  { valor: 'ya_no_aplica_motivo', etiqueta: 'Ya no se cumple el motivo de la cancelación' },
  { valor: 'cancelado_por_error', etiqueta: 'Se canceló por error' },
] as const

export function etiquetaMotivoDeshacerCancelacion(valor: string | null): string {
  return MOTIVOS_DESHACER_CANCELACION.find((m) => m.valor === valor)?.etiqueta ?? '—'
}
