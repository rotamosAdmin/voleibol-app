type StatusBadgeProps = {
  label: string
  tono?: 'info' | 'exito' | 'advertencia' | 'error' | 'neutral'
}

const TONOS: Record<NonNullable<StatusBadgeProps['tono']>, string> = {
  info: 'bg-info/10 text-info',
  exito: 'bg-success/10 text-success',
  advertencia: 'bg-competicion/20 text-ink',
  error: 'bg-danger/10 text-danger',
  neutral: 'bg-line/40 text-text-secondary',
}

/**
 * Badge pequeño y funcional — ver docs/DESIGN.md §15. No decide el color a
 * partir del texto: el llamador traduce su estado de negocio (p. ej.
 * "federado"/"pendiente"/"cancelado") al `tono` correspondiente, para no
 * acoplar este componente a ningún vocabulario de dominio concreto.
 */
export default function StatusBadge({ label, tono = 'neutral' }: StatusBadgeProps) {
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium font-body ${TONOS[tono]}`}>
      {label}
    </span>
  )
}
