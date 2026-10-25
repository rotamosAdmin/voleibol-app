import type { ReactNode } from 'react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'
import { ETIQUETA_ESTADO_PARTIDO_LIGA, TONO_ESTADO_PARTIDO_LIGA } from '@/lib/ligas/resultadoPartidoLiga'
import { diaHora } from '@/lib/formatoFecha'
import EscudoPartidoLiga from './EscudoPartidoLiga'
import TablaSetsLiga from './TablaSetsLiga'

type Props = {
  partido: PartidoLigaVista
  zona: string
  puedeAnular: boolean
  puedeCorregir: boolean
  ocupado: boolean
  verDetalles: boolean
  cabecera: ReactNode
  mensajeError: ReactNode
  panelNoPresentado: ReactNode
  botonNoPresentado: ReactNode
  onAlternarDetalles: () => void
  onVerActa: () => void
  onCambiarEstado: (estado: 'en_curso' | 'pendiente') => void
  /** Corregir un finalizado: el modal pide confirmación antes de reabrirlo. */
  onCorregir: () => void
}

function EquipoDetalle({ nombre, escudoUrl, ultimoPunto, sets }: { nombre: string; escudoUrl: string | null; ultimoPunto: string | number; sets: number }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <EscudoPartidoLiga url={escudoUrl} nombre={nombre} tamano="detalle" />
      <p className="max-w-full truncate font-display text-base font-bold uppercase text-ink">{nombre}</p>
      <p className="font-display text-4xl font-bold leading-none text-ink">{ultimoPunto}</p>
      <p className="font-body text-xs text-text-secondary">{sets} Sets</p>
    </div>
  )
}

/** Detalle del partido de liga (pendiente, finalizado o anulado): equipos, marcador, sets, estado y acciones. */
export default function DetallePartidoLiga({
  partido,
  zona,
  puedeAnular,
  puedeCorregir,
  ocupado,
  verDetalles,
  cabecera,
  mensajeError,
  panelNoPresentado,
  botonNoPresentado,
  onAlternarDetalles,
  onVerActa,
  onCambiarEstado,
  onCorregir,
}: Props) {
  const { estado, reglas } = partido
  const local = partido.localNombre
  const visitante = partido.visitanteNombre
  const hayMarcador = partido.setsLocal !== null && partido.setsVisitante !== null
  const ultimoSet = partido.sets.length > 0 ? partido.sets[partido.sets.length - 1] : null
  const ausenteNombre = partido.ausenteId === partido.localId ? local : partido.ausenteId === partido.visitanteId ? visitante : null

  return (
    <div className="flex flex-col gap-4 pr-8">
      {cabecera}

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3">
        <EquipoDetalle nombre={local} escudoUrl={partido.localEscudoUrl} ultimoPunto={ultimoSet ? ultimoSet.local : '-'} sets={hayMarcador ? partido.setsLocal! : 0} />
        <p className="pt-24 font-display text-2xl font-bold text-text-secondary">-</p>
        <EquipoDetalle
          nombre={visitante}
          escudoUrl={partido.visitanteEscudoUrl}
          ultimoPunto={ultimoSet ? ultimoSet.visitante : '-'}
          sets={hayMarcador ? partido.setsVisitante! : 0}
        />
      </div>

      <TablaSetsLiga sets={partido.sets} totalSets={reglas.setsPartido} localNombre={local} visitanteNombre={visitante} />

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={ETIQUETA_ESTADO_PARTIDO_LIGA[estado]} tono={TONO_ESTADO_PARTIDO_LIGA[estado]} />
        {ausenteNombre && <span className="font-body text-xs text-text-secondary">No se presentó {ausenteNombre}</span>}
      </div>

      {estado === 'no_jugado' && (
        <p className="font-body text-sm text-text-secondary">Partido anulado: no puntúa y su cruce queda libre para otra jornada.</p>
      )}

      {verDetalles && (
        <dl className="flex flex-col gap-1 rounded-lg border border-line p-3 font-body text-sm text-ink">
          <div>
            <dt className="inline text-text-secondary">Fecha: </dt>
            <dd className="inline">{diaHora(partido.fechaHora, zona)}</dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Pabellón: </dt>
            <dd className="inline">{partido.pabellonNombre}</dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Cancha: </dt>
            <dd className="inline">{partido.canchaNombre}</dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Temporada: </dt>
            <dd className="inline">{partido.temporadaNombre}</dd>
          </div>
        </dl>
      )}

      {mensajeError}
      {panelNoPresentado}

      <div className="flex flex-col gap-2">
        {estado === 'pendiente' && (
          <PrimaryButton type="button" disabled={ocupado} onClick={() => onCambiarEstado('en_curso')}>
            Iniciar partido
          </PrimaryButton>
        )}
        {estado === 'finalizado' && puedeCorregir && (
          <SecondaryButton type="button" disabled={ocupado} onClick={onCorregir}>
            Corregir resultado
          </SecondaryButton>
        )}
        {estado === 'no_jugado' && puedeAnular && (
          <SecondaryButton type="button" disabled={ocupado} onClick={() => onCambiarEstado('pendiente')}>
            Reabrir partido
          </SecondaryButton>
        )}
        {partido.inicioEn && (
          <SecondaryButton type="button" onClick={onVerActa}>
            Ver acta
          </SecondaryButton>
        )}
        <SecondaryButton type="button" aria-expanded={verDetalles} onClick={onAlternarDetalles}>
          {verDetalles ? 'Ocultar detalles' : 'Ver detalles'}
        </SecondaryButton>
        {botonNoPresentado}
      </div>
    </div>
  )
}
