type StatusBadgeProps = {
  label: string
  tono?: 'info' | 'exito' | 'advertencia' | 'error' | 'neutral'
  /**
   * Variante sólida (fondo opaco, texto blanco o negro según contraste) en
   * vez del fondo suave por defecto — p. ej. el estado "En curso"/"Pendiente"
   * de Inicio del Entrenador (issue #204), que necesita destacar más que el
   * resto del texto de la tarjeta. El resto de usos de `StatusBadge` (el
   * "Hoy" de Cuadrante, el showcase de /design-system, el listado de
   * importación) no la pasan y no cambian.
   */
  solido?: boolean
  /**
   * Feature #843 (estado de un pabellón, mockup
   * `docs/mockups/venues/gestionPabellones_Desktop.png`): punto del color del
   * tono antes del texto en la variante suave («● Activo»). El estado nunca
   * depende solo del punto: el texto sigue ahí.
   */
  punto?: boolean
}

const TONOS: Record<NonNullable<StatusBadgeProps['tono']>, string> = {
  info: 'bg-info/10 text-info',
  exito: 'bg-success/10 text-success',
  advertencia: 'bg-competicion/20 text-ink',
  error: 'bg-danger/10 text-danger',
  neutral: 'bg-line/40 text-text-secondary',
}

const TONOS_PUNTO: Record<NonNullable<StatusBadgeProps['tono']>, string> = {
  info: 'bg-info',
  exito: 'bg-success',
  advertencia: 'bg-competicion',
  error: 'bg-danger',
  neutral: 'bg-text-secondary',
}

const TONOS_SOLIDOS: Record<NonNullable<StatusBadgeProps['tono']>, string> = {
  info: 'bg-info text-white',
  exito: 'bg-success text-white',
  advertencia: 'bg-competicion text-ink',
  error: 'bg-danger text-white',
  neutral: 'bg-line text-ink',
}

/**
 * Badge pequeño y funcional — ver docs/DESIGN.md §15. No decide el color a
 * partir del texto: el llamador traduce su estado de negocio (p. ej.
 * "federado"/"pendiente"/"cancelado") al `tono` correspondiente, para no
 * acoplar este componente a ningún vocabulario de dominio concreto.
 */
export default function StatusBadge({ label, tono = 'neutral', solido = false, punto = false }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium font-body text-xs px-2 py-0.5 ${
        solido ? `rounded-full ${TONOS_SOLIDOS[tono]}` : `rounded ${TONOS[tono]}`
      }`}
    >
      {punto && !solido && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONOS_PUNTO[tono]}`} aria-hidden="true" />}
      {solido && tono === 'exito' && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" aria-hidden="true" />}
      {label}
    </span>
  )
}
