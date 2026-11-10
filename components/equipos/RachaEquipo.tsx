import StatusBadge from '@/components/ui/StatusBadge'

/**
 * Feature #1066: racha de los últimos partidos de un equipo, una insignia V
 * (`exito`) o D (`error`) por partido. `racha` viene del más reciente al más
 * antiguo; se pinta cronológicamente, con el último partido a la derecha.
 */
export default function RachaEquipo({ racha }: { racha: boolean[] }) {
  if (racha.length === 0) return null
  return (
    <div className="flex items-center gap-2">
      <span className="font-body text-xs text-text-secondary">Últimos {racha.length}</span>
      <span className="flex items-center gap-1">
        {[...racha].reverse().map((victoria, i) => (
          <StatusBadge key={i} label={victoria ? 'V' : 'D'} tono={victoria ? 'exito' : 'error'} />
        ))}
      </span>
    </div>
  )
}
