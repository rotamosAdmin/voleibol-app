import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { claseResultado, origenResultado } from '@/lib/partidos/resultadoProvisional'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

/**
 * Resultado de un partido finalizado en una fila de agenda — mismo criterio
 * que la fila de resultados de `CalendarioPartidosCard`: verde si se ganó,
 * rojo si no, con el desglose por set debajo si se conoce, y "—" sin
 * marcador (partido manual: los sets solo llegan por sincronización).
 * Extraído de `BloqueHoyEnElClub` (issue #615) para reutilizarlo tal cual en
 * `BloqueHoyEntrenador` (feature #599). Feature #799: «· manual» si el
 * marcador lo puso un administrador. Feature #1110: «· provisional» si es el
 * del marcador en directo.
 */
export default function MarcadorPartido({
  partido,
}: {
  partido: Pick<PartidoCalendarioDeportista, 'setsFavor' | 'setsContra' | 'detalleSets' | 'resultadoManual' | 'resultadoProvisional'>
}) {
  if (partido.setsFavor === null || partido.setsContra === null) {
    return <p className="mt-0.5 font-body text-xs font-bold text-text-secondary">—</p>
  }

  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  return (
    <>
      <p className={`mt-0.5 font-body text-xs font-bold ${claseResultado(partido)}`}>
        {partido.setsFavor} - {partido.setsContra}
        {origenResultado(partido) && <span className="font-normal text-text-secondary">{origenResultado(partido)}</span>}
      </p>
      {detalleSetsTexto && <p className="mt-0.5 truncate font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
    </>
  )
}
