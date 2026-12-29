'use client'

import { ReactNode } from 'react'
import Modal from '@/components/ui/Modal'
import { claseTipoLiga, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { claseResultado, ETIQUETA_RESULTADO_PROVISIONAL } from '@/lib/partidos/resultadoProvisional'
import EnlaceCronologia from '@/components/partidos/EnlaceCronologia'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import StatusBadge from '@/components/ui/StatusBadge'
import AccionesMarcador from '@/components/partidos/AccionesMarcador'
import EnlaceActa from '@/components/partidos/EnlaceActa'
import EnlaceResultadosJornada from '@/components/partidos/EnlaceResultadosJornada'
import { ETIQUETA_RESULTADO_MANUAL } from '@/lib/partidos/resultadoManual'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { EncabezadoPartido, EscudosPartido, InformacionPartido } from './BloquesDetallePartido'

type DetallePartidoJugadoModalProps = {
  partido: PartidoCalendarioDeportista
  onCerrar: () => void
  /** Feature #755: contenido bajo "Información del partido" — «Gestionar partido» en Administración. Mismo criterio que el `pie` de `DetalleProximoPartidoModal`. */
  pie?: ReactNode
}

/**
 * Detalle de solo lectura de un partido ya jugado, abierto desde una fila de
 * `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal` (issue #444,
 * épica #430). Sin mockup propio (los mockups de la #444 no cubren el
 * detalle de un partido pasado) — reutiliza la misma composición visual que
 * `DetalleProximoPartidoModal` (issue #436: cabecera con fecha/equipos/badge
 * de tipo, bloque de escudos, "Información del partido") pero sin el
 * recuadro de Google Maps ni el toggle de asistencia: no tienen sentido
 * sobre un partido que ya ocurrió. El bloque de escudos añade el resultado
 * en sets entre ambos (en vez de "vs"), con el mismo criterio de color que
 * `ListaResultadosCompacta` (issue #467): verde si se ganó, rojo si no.
 * Escudos reales de ambos equipos (issue #460, corregido en la #488: esta
 * composición se quedó con el icono `Shield` fijo al copiarse de
 * `DetalleProximoPartidoModal`, sin la lógica de la #460) — mismo criterio
 * que ese modal: solo si `origen === 'sincronizado'` y el proveedor dio el
 * id de club y su propio código (`proveedorCode`, issue #505), con fallback
 * a `Shield` si falta alguno o si la imagen falla al cargar.
 *
 * Issue #538: el badge/fila "Tipo" usan `etiquetaTipoPartido` en vez del
 * `tipoLiga` genérico a pelo — con competición sincronizada enlazada,
 * muestran su `tipoCompeticion` real (mismo criterio que la fila de origen).
 */
export default function DetallePartidoJugadoModal({ partido, onCerrar, pie }: DetallePartidoJugadoModalProps) {
  const zona = useZonaClub()
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  return (
    <Modal etiqueta="Resultado del partido" onCerrar={onCerrar} conCerrar>
      <EncabezadoPartido
        partido={partido}
        hora={horaEnZona(new Date(partido.fechaHora), zona)}
        huecoCerrar
        insignias={
          <span
            className={`max-w-[9rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
          >
            {etiquetaTipoPartido(partido)}
          </span>
        }
      />

      {/* Issue #520: el marcador en su caja de la altura del escudo, sin partirse en dos líneas. */}
      <EscudosPartido
        partido={partido}
        centro={
          haySets ? (
            <span className={`whitespace-nowrap font-display text-2xl font-bold ${claseResultado(partido)}`}>
              {partido.setsFavor} - {partido.setsContra}
            </span>
          ) : (
            <span className="whitespace-nowrap font-body text-xs font-medium text-text-secondary">vs</span>
          )
        }
      />

      {/* Feature #1109: el resultado puede llegar antes de que se termine de anotar. */}
      <AccionesMarcador partido={partido} className="mt-3" />

      {detalleSetsTexto && <p className="mt-2 text-center font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
      {partido.resultadoManual && (
        <div className="mt-2 flex justify-center">
          <StatusBadge label={ETIQUETA_RESULTADO_MANUAL} tono="neutral" />
        </div>
      )}
      {partido.resultadoProvisional && (
        <div className="mt-2 flex justify-center">
          <StatusBadge label={ETIQUETA_RESULTADO_PROVISIONAL} tono="neutral" />
        </div>
      )}
      {/* Features #860 y #877 */}
      {(partido.actaUrl || partido.actaLiga) && (
        <div className="mt-1 flex justify-center">
          <EnlaceActa url={partido.actaUrl} actaLiga={partido.actaLiga} variante="detalle" />
        </div>
      )}
      {/* Feature #1110: también con el resultado oficial. */}
      {partido.conCronologia && (
        <div className="flex justify-center">
          <EnlaceCronologia partidoId={partido.id} />
        </div>
      )}
      {/* Feature #868: bajo el acta; solo con competición sincronizada y jornada. */}
      <div className="flex justify-center">
        <EnlaceResultadosJornada partidoId={partido.id} competicionId={partido.competicionId} jornada={partido.jornada} />
      </div>

      <hr className="my-4 border-line" />

      <InformacionPartido partido={partido} />

      {pie}
    </Modal>
  )
}
