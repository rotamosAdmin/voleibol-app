import { ChevronRight, LayoutGrid, Lock, Plus, TriangleAlert } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { faltantesDeCancha } from '@/lib/pabellones/faltantes'
import type { CanchaPabellon } from '../modelo'

/** Estado de una cancha en la lista del panel: texto e icono además del color. */
function EstadoCancha({ cancha, avisosBalones }: { cancha: CanchaPabellon; avisosBalones: boolean }) {
  if (!cancha.efectivamenteDisponible) {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium font-body text-text-secondary">
        <Lock size={14} aria-hidden="true" />
        Cerrada
      </span>
    )
  }
  if (!avisosBalones) {
    return <span className="text-xs font-body text-text-secondary">Sin comprobar</span>
  }
  if (faltantesDeCancha(cancha).length > 0) {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium font-body text-danger">
        <TriangleAlert size={14} aria-hidden="true" />
        Necesita revisión
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium font-body text-club">
      <span className="h-2 w-2 rounded-full bg-club" aria-hidden="true" />
      Correcto
    </span>
  )
}

type Props = {
  canchas: CanchaPabellon[]
  avisosBalones: boolean
  puedeAnadir: boolean
  onAbrir: (canchaId: string) => void
  onAnadir: () => void
}

export default function ListaCanchasPabellon({ canchas, avisosBalones, puedeAnadir, onAbrir, onAnadir }: Props) {
  return (
    <section aria-label="Canchas del pabellón" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-body text-base font-bold text-ink">Canchas del pabellón ({canchas.length})</h3>
        {puedeAnadir && (
          <PrimaryButton type="button" onClick={onAnadir} className="flex h-9 items-center gap-1.5 px-3 text-sm">
            <Plus size={16} aria-hidden="true" />
            Añadir cancha
          </PrimaryButton>
        )}
      </div>
      {canchas.length === 0 ? (
        <p className="rounded-lg border border-line p-3 text-sm font-body text-text-secondary">Este pabellón todavía no tiene canchas.</p>
      ) : (
        <ul className="flex flex-col gap-2 rounded-lg border border-line p-2">
          {canchas.map((cancha) => (
            <li key={cancha.id}>
              <button
                type="button"
                onClick={() => onAbrir(cancha.id)}
                aria-label={`Abrir ${cancha.nombre}`}
                className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:bg-marfil"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
                  <LayoutGrid size={18} />
                </span>
                <span className="min-w-0 flex-1 truncate font-body text-sm font-semibold text-ink">{cancha.nombre}</span>
                <EstadoCancha cancha={cancha} avisosBalones={avisosBalones} />
                <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
