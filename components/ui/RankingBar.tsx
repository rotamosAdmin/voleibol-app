type RankingBarTono = 'error' | 'advertencia'

type RankingBarProps = {
  etiqueta: string
  valor: number
  /** Valor del primero del ranking — controla el ancho relativo de la barra. */
  max: number
  tono: RankingBarTono
}

const TONOS: Record<RankingBarTono, string> = {
  error: 'bg-danger',
  advertencia: 'bg-competicion',
}

/**
 * Fila de ranking (etiqueta + valor + barra de progreso) — techdebt #408:
 * `app/admin/estadisticas` y `app/admin/reasignaciones` reimplementaban esta
 * misma anatomía de forma idéntica en cuatro sitios (solo cambiaba el color
 * de la barra). Sin mockup propio: nace del refactor, no de una pantalla
 * nueva.
 */
export default function RankingBar({ etiqueta, valor, max, tono }: RankingBarProps) {
  const porcentaje = max > 0 ? Math.min(100, (valor / max) * 100) : 0
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm font-body">
        <span className="text-ink">{etiqueta}</span>
        <span className="text-text-secondary">{valor}</span>
      </div>
      <div className="h-2 rounded bg-line">
        <div className={`h-2 rounded ${TONOS[tono]}`} style={{ width: `${porcentaje}%` }} />
      </div>
    </div>
  )
}
