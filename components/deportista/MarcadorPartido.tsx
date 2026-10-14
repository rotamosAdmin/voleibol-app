import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

/**
 * Resultado de un partido finalizado en una fila de agenda — mismo criterio
 * que la fila de resultados de `CalendarioPartidosCard`: verde si se ganó,
 * rojo si no, con el desglose por set debajo si se conoce, y "—" sin
 * marcador (partido manual: los sets solo llegan por sincronización).
 * Extraído de `BloqueHoyEnElClub` (issue #615) para reutilizarlo tal cual en
 * `BloqueHoyEntrenador` (feature #599). Feature #799: «· manual» si el
 * marcador lo puso un administrador.
 */
export default function MarcadorPartido({ partido }: { partido: PartidoCalendarioDeportista }) {
  if (partido.setsFavor === null || partido.setsContra === null) {
    return <p className="mt-0.5 font-body text-xs font-bold text-text-secondary">—</p>
  }

  const gano = partido.setsFavor > partido.setsContra
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  return (
    <>
      <p className={`mt-0.5 font-body text-xs font-bold ${gano ? 'text-club' : 'text-danger'}`}>
        {partido.setsFavor} - {partido.setsContra}
        {partido.resultadoManual && <span className="font-normal text-text-secondary"> · manual</span>}
      </p>
      {detalleSetsTexto && <p className="mt-0.5 truncate font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
    </>
  )
}
