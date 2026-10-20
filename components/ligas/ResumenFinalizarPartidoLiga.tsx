'use client'

import { Check, Clock } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import EscudoPartidoLiga from './EscudoPartidoLiga'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Equipo = { nombre: string; escudoUrl: string | null; sets: number }

/**
 * «¿Finalizar partido?» (feature #876, mockup
 * `docs/mockups/league/Referee_Match_Detail_Mobile.png`): resumen con la hora
 * de inicio y de fin y los sets de cada equipo antes de confirmar. La hora de
 * fin que se muestra es la de ahora; la que queda en el acta la pone el
 * servidor al confirmar.
 */
export default function ResumenFinalizarPartidoLiga({
  inicioEn,
  finEn,
  local,
  visitante,
  ocupado,
  error,
  onConfirmar,
  onCancelar,
}: {
  inicioEn: string | null
  finEn: string
  local: Equipo
  visitante: Equipo
  ocupado: boolean
  error: string | null
  onConfirmar: () => void
  onCancelar: () => void
}) {
  const zona = useZonaClub()
  const hora = (etiqueta: string, instante: string | null) => (
    <div className="flex items-center gap-3 py-2">
      <Clock size={20} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
      <div>
        <p className="font-body text-xs text-text-secondary">{etiqueta}</p>
        <p className="font-display text-lg font-bold text-ink">{instante ? horaEnZona(instante, zona) : '-'}</p>
      </div>
    </div>
  )
  const equipo = (e: Equipo) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <EscudoPartidoLiga url={e.escudoUrl} nombre={e.nombre} />
      <p className="max-w-full truncate font-body text-sm font-semibold text-ink">{e.nombre}</p>
      <p className="font-display text-3xl font-bold leading-none text-ink">{e.sets}</p>
      <p className="font-body text-xs text-text-secondary">Sets</p>
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-club/10 text-club">
          <Check size={28} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h3 className="font-display text-xl font-bold uppercase text-ink">¿Finalizar partido?</h3>
        <p className="font-body text-sm text-text-secondary">Se guardará el resultado y las horas del encuentro.</p>
      </div>

      <div className="divide-y divide-line rounded-lg border border-line px-3">
        {hora('Inicio del partido', inicioEn)}
        {hora('Fin del partido', finEn)}
      </div>

      <div className="flex items-stretch gap-2 rounded-lg border border-line p-3">
        {equipo(local)}
        <div className="w-px bg-line" aria-hidden="true" />
        {equipo(visitante)}
      </div>

      {error && (
        <p role="alert" className="font-body text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <PrimaryButton type="button" tono="accion" disabled={ocupado} onClick={onConfirmar}>
          Confirmar
        </PrimaryButton>
        <SecondaryButton type="button" disabled={ocupado} onClick={onCancelar}>
          Cancelar
        </SecondaryButton>
      </div>
    </div>
  )
}
