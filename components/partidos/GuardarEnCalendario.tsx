'use client'

import { ReactNode, useState } from 'react'
import { CalendarDays, CalendarPlus, ChevronRight, Download } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import LogoGoogle from '@/components/ui/LogoGoogle'
import {
  contenidoIcs,
  enlaceGoogleCalendar,
  enlaceOutlook,
  eventoCalendarioPartido,
  nombreFicheroIcs,
  type DatosEventoPartido,
} from '@/lib/partidos/eventoCalendario'

type GuardarEnCalendarioProps = {
  partido: DatosEventoPartido
  /**
   * `boton` (por defecto): «Guardar en calendario» a todo el ancho, en el
   * detalle de un partido. `icono`: `CalendarPlus` de 44 px, en el hueco de
   * acciones de una fila de la lista (`FilaPartidoModulo`).
   */
  variante?: 'boton' | 'icono'
}

/**
 * «Guardar en calendario» de un partido pendiente (feature #807): al
 * pulsarlo pregunta en cuál, en un `Modal` — Google Calendar y Outlook
 * abren su pantalla de nuevo evento con los datos rellenos; Apple descarga
 * un `.ics` (`lib/partidos/eventoCalendario.ts`). Quien lo monta decide si
 * el partido se puede guardar (`puedeGuardarEnCalendario`).
 */
export default function GuardarEnCalendario({ partido, variante = 'boton' }: GuardarEnCalendarioProps) {
  const [abierto, setAbierto] = useState(false)
  const evento = eventoCalendarioPartido(partido)

  function descargarIcs() {
    const url = URL.createObjectURL(new Blob([contenidoIcs(evento)], { type: 'text/calendar;charset=utf-8' }))
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = nombreFicheroIcs(evento)
    document.body.appendChild(enlace)
    enlace.click()
    enlace.remove()
    URL.revokeObjectURL(url)
    setAbierto(false)
  }

  return (
    <>
      {variante === 'icono' ? (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          aria-haspopup="dialog"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-marfil hover:text-club"
          aria-label="Guardar en calendario"
          title="Guardar en calendario"
        >
          <CalendarPlus size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        <SecondaryButton type="button" onClick={() => setAbierto(true)} aria-haspopup="dialog" className="flex w-full items-center justify-center gap-1.5 text-sm">
          <CalendarPlus size={16} strokeWidth={1.75} aria-hidden="true" />
          Guardar en calendario
        </SecondaryButton>
      )}

      {abierto && (
        <Modal titulo="Guardar en calendario" onCerrar={() => setAbierto(false)} conCerrar>
          <p className="font-body text-sm text-text-secondary">{evento.titulo}</p>
          <ul className="mt-3 flex flex-col divide-y divide-line rounded-lg border border-line">
            <OpcionCalendario icono={<LogoGoogle size={18} />} texto="Google Calendar" href={enlaceGoogleCalendar(evento)} onElegir={() => setAbierto(false)} />
            <OpcionCalendario
              icono={<CalendarDays size={18} strokeWidth={1.75} className="text-club" />}
              texto="Outlook"
              href={enlaceOutlook(evento)}
              onElegir={() => setAbierto(false)}
            />
            <OpcionCalendario
              icono={<Download size={18} strokeWidth={1.75} className="text-club" />}
              texto="Apple Calendar"
              detalle="Descarga un archivo .ics"
              onElegir={descargarIcs}
            />
          </ul>
        </Modal>
      )}
    </>
  )
}

function OpcionCalendario({
  icono,
  texto,
  detalle,
  href,
  onElegir,
}: {
  icono: ReactNode
  texto: string
  detalle?: string
  href?: string
  onElegir: () => void
}) {
  const contenido = (
    <>
      <span className="flex w-6 shrink-0 justify-center" aria-hidden="true">
        {icono}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-body text-sm font-medium text-ink">{texto}</span>
        {detalle && <span className="font-body text-xs text-text-secondary">{detalle}</span>}
      </span>
      <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
    </>
  )
  const clase = 'flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-marfil'

  return (
    <li>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onElegir} className={clase}>
          {contenido}
        </a>
      ) : (
        <button type="button" onClick={onElegir} className={clase}>
          {contenido}
        </button>
      )}
    </li>
  )
}
