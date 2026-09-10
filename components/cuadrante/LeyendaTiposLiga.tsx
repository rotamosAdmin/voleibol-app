import { TIPOS_LIGA, coloresTipoLiga } from '@/lib/clasificacionEquipos'

/**
 * Explica el color de fondo de TrainingCard (por tipo de liga) en el
 * cuadrante — issue #203. Sin esto, el color no se entiende por sí solo.
 */
export default function LeyendaTiposLiga() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-body text-xs text-text-secondary">
      {TIPOS_LIGA.map((tipo) => (
        <span key={tipo.valor} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${coloresTipoLiga(tipo.valor).solido}`} />
          {tipo.etiqueta}
        </span>
      ))}
    </div>
  )
}
