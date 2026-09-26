'use client'

import { useEffect, useState } from 'react'
import { Megaphone } from 'lucide-react'
import type { MensajeEntrenadorDeportista } from '@/lib/deportista/obtenerMensajeEntrenadorDeportista'
import StatusBadge from '@/components/ui/StatusBadge'

type MensajeEntrenadorCardProps = {
  mensaje: MensajeEntrenadorDeportista
}

/**
 * Tarjeta "Mensaje del entrenador" del Dashboard del Jugador (issue #440,
 * épica #430) — mismo patrón visual que `ProximoEntrenamientoCard`/
 * `ProximoPartidoCard` (icono circular + título), pero sin modal de
 * detalle: a diferencia de esas tarjetas, aquí no hay más información que
 * mostrar aparte de lo que ya cabe en la propia tarjeta (título, contenido,
 * fecha), así que un segundo nivel de detalle no aportaría nada. Compone
 * el `StatusBadge` de leído/no leído siguiendo el mismo criterio que el de
 * confirmado/no asiste de esas tarjetas.
 *
 * Icono `Megaphone` (bugfix #480, sobre mockup `mensajeEntrenador.png`) —
 * antes `MessageSquare`, no correspondía al rediseño. Fecha y hora siempre
 * en Europe/Madrid: no existe una zona horaria por usuario en el modelo de
 * datos, así que "la zona horaria del usuario" de la issue se resuelve con
 * el valor por defecto que la propia issue indica (Madrid, España), igual
 * que el resto de fechas de la app. Contenido y fecha van dentro de una
 * caja `bg-club/5` (mismo tinte que el fondo "hoy" de `WeekGridDesktop`/
 * `DiaColumnaCuadrante`, aquí para destacar el mensaje en sí, tal y como
 * lo muestra el mock) en vez de sueltos sobre el fondo blanco de la
 * tarjeta.
 *
 * El `StatusBadge` refleja el estado de lectura tal y como llegó del
 * servidor en esta carga de página (no se actualiza de forma optimista al
 * marcar como leído): el objetivo es que la próxima vez que el deportista
 * entre ya aparezca leído, no que el badge cambie delante de sus ojos
 * mientras todavía está leyendo el mensaje.
 */
export default function MensajeEntrenadorCard({ mensaje }: MensajeEntrenadorCardProps) {
  const [leidoInicial] = useState(mensaje.leido)

  useEffect(() => {
    if (mensaje.leido) return
    fetch('/api/deportistas/mensaje-leido', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mensajeId: mensaje.id }),
    }).catch(() => {})
    // Solo al montar la tarjeta de este mensaje concreto — un mensaje
    // nuevo del entrenador renderiza una tarjeta nueva (`key` distinta en
    // el dashboard), así que no hace falta re-disparar este efecto por
    // cambios posteriores en `mensaje`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mensaje.id])

  const fechaPublicacion = new Date(mensaje.publicadoEn)
  const fecha = fechaPublicacion.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  })
  const hora = fechaPublicacion.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid',
  })

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
            <Megaphone size={20} strokeWidth={1.75} />
          </span>
          <h3 className="truncate font-body text-base font-bold text-ink">{mensaje.titulo}</h3>
        </div>
        <StatusBadge label={leidoInicial ? 'Leído' : 'Nuevo'} tono={leidoInicial ? 'neutral' : 'info'} />
      </div>

      <div className="mt-3 rounded-lg bg-club/5 p-3">
        <p className="whitespace-pre-wrap font-body text-sm text-ink">{mensaje.contenido}</p>

        <p className="mt-3 font-body text-xs text-text-secondary">
          {fecha}, {hora}
          {mensaje.entrenadorNombre ? ` · ${mensaje.entrenadorNombre}` : ''}
        </p>
      </div>
    </div>
  )
}
