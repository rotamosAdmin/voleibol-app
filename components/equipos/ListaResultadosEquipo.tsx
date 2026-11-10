'use client'

import { Volleyball } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { fechaCorta } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

/** Un resultado de nuestro equipo, visto desde él (`ResultadoEquipo` de la ficha o un partido de la web pública). */
export type FilaResultado = {
  id: string
  jornada: string | null
  fechaHora: string
  esLocal: boolean
  rival: string
  rivalClubIdExterno: string | null
  setsFavor: number
  setsContra: number
  detalleSets: { favor: number; contra: number }[] | null
}

/**
 * Feature #1066: resultados de un equipo, uno por fila (jornada, fecha, sede,
 * rival con escudo y marcador en sets con sus parciales). La usan la ficha del
 * equipo (todos los disputados) y el modal de la web pública (los últimos 5).
 * Victoria en `text-club`, derrota en `text-danger`, como el análisis del rival.
 */
export default function ListaResultadosEquipo({
  resultados,
  proveedorCode,
}: {
  resultados: FilaResultado[]
  proveedorCode: string | null
}) {
  const zona = useZonaClub()
  if (resultados.length === 0) {
    return (
      <EmptyState
        sinMarco
        compacta
        icono={<Volleyball size={32} className="text-club" aria-hidden="true" />}
        titulo="Sin resultados"
        descripcion="Todavía no se ha disputado ningún partido."
      />
    )
  }

  return (
    <ul className="flex flex-col">
      {resultados.map((r) => {
        const gano = r.setsFavor > r.setsContra
        const parciales = formatearDetalleSets(r.detalleSets)
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
            <span className="w-16 shrink-0 font-body text-xs text-text-secondary">{r.jornada ? `Jornada ${r.jornada}` : fechaCorta(r.fechaHora, zona)}</span>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <EscudoEquipo clubIdExterno={r.rivalClubIdExterno} proveedorCode={proveedorCode} />
              <span className="min-w-0 truncate font-body text-sm text-ink">
                <span className="text-text-secondary">{r.esLocal ? 'vs' : '@'}</span> {r.rival}
              </span>
            </span>
            <span className={`font-display text-base font-bold ${gano ? 'text-club' : 'text-danger'}`}>
              {r.setsFavor} - {r.setsContra}
            </span>
            {parciales && <span className="w-full pl-[4.75rem] font-body text-xs text-text-secondary">{parciales}</span>}
          </li>
        )
      })}
    </ul>
  )
}
