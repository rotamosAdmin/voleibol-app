'use client'

import { ReactNode, useState } from 'react'
import { ChevronRight, Clock, MapPin } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { claseTipoLiga, etiquetaDe, TIPOS_LIGA } from '@/lib/clasificacionEquipos'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from './DetallePartidoJugadoModal'
import DetalleCalendarioPartidosModal from './DetalleCalendarioPartidosModal'

const ESTADOS_NO_PROXIMOS = ['cancelado', 'finalizado']

type CalendarioPartidosCardProps = {
  partidos: PartidoCalendarioDeportista[]
  /** "Tus próximos partidos" (mockup `misProximosPartidos.png`) o "Calendario de partidos" (mockup `calendarioPartidos.png`) — mismo componente, título/icono por props (issue #444). */
  titulo: string
  icono: ReactNode
  /**
   * Recorta la lista visible en la tarjeta a los N primeros (issue #433,
   * dashboard: "Tus próximos partidos" muestra solo 2, "Calendario de
   * partidos" los muestra todos) — se aplica después de decidir
   * próximos/históricos, nunca antes: si se recortara `partidos` de entrada
   * un `equipo` sin próximos perdería el fallback a históricos. "Ver
   * todos"/el modal de detalle siguen viendo la lista completa sin recorte.
   */
  limite?: number
}

/**
 * Tarjeta "Calendario de partidos" del Dashboard del Jugador — componente
 * contractual, ver mockups `public/components/misProximosPartidos.png` y
 * `public/components/calendarioPartidos.png` (issue #444, épica #430): la
 * propia issue pide un único componente con `título`/`icono` por props en
 * vez de una variante nueva (mismo criterio que "ampliar mediante props" de
 * `docs/WORKFLOW.md`), sobre `obtenerCalendarioPartidosDeportista` (issue
 * #432, ampliada en la #444 con los mismos campos que ya devuelve
 * `obtenerProximoPartidoDeportista` + `setsFavor`/`setsContra`).
 *
 * Fila con el mismo patrón visual que `BloqueProximosPartidos` (issue #382),
 * salvo un detalle propio de este mockup (`misProximosPartidos.png`): la
 * casilla de fecha va rellena (`bg-club/10`, sin borde) con los tres textos
 * en `text-club`, no bordeada con `text-ink`/`text-text-secondary` como en
 * `BloqueProximosPartidos` (issue #481: el mock la establece rellena, no con
 * el mismo fondo que la tarjeta). El
 * badge de tipo (mockup: "Liga"/"Amistoso") reutiliza `tipoLiga` del equipo
 * (`claseTipoLiga`/`TIPOS_LIGA`) en vez de esa distinción literal — no existe
 * en `partidos` (decisión explícita del usuario, mismo criterio ya fijado
 * para `ProximoPartidoCard`/`BloqueProximosPartidos`/`DetalleProximoPartidoModal`,
 * ver docs/DESIGN.md §"Deportista (épica #430)").
 *
 * Regla de la propia issue #444 ("solo tiene sentido si existe calendario de
 * partidos... si no lo hay, aparecerán solo los resultados históricos"):
 * muestra los próximos partidos no cancelados; si no hay ninguno, cae a los
 * resultados ya jugados (más reciente primero) — sin mockup propio para ese
 * estado, mismo criterio de fila a mano que el resto de la tarjeta. Sin
 * ningún partido en ninguno de los dos casos, `EmptyState`.
 *
 * "Ver todos" abre `DetalleCalendarioPartidosModal` con el calendario
 * completo de la temporada (mockup `detalleCalendarioPartidos.png`). Cada
 * fila abre el detalle del partido: `DetalleProximoPartidoModal` tal cual
 * (con asistencia) si es futuro, o `DetallePartidoJugadoModal` de solo
 * lectura (con resultado) si ya se jugó — mismo criterio en las dos listas
 * de este componente y en el modal de calendario completo.
 */
export default function CalendarioPartidosCard({ partidos, titulo, icono, limite }: CalendarioPartidosCardProps) {
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoCalendarioDeportista | null>(null)
  const [calendarioAbierto, setCalendarioAbierto] = useState(false)
  // Fija "ahora" al montar (lazy init de useState) en vez de leer Date.now()
  // directamente en el cuerpo del componente — regla de pureza de React: el
  // render no puede depender de una llamada impura que cambie entre
  // renders.
  const [ahora] = useState(() => Date.now())

  const proximos = partidos.filter((p) => !ESTADOS_NO_PROXIMOS.includes(p.estado) && new Date(p.fechaHora).getTime() >= ahora)
  const historicos = partidos.filter((p) => p.estado === 'finalizado').slice().reverse()
  const lista = proximos.length > 0 ? proximos : historicos
  const listaVisible = limite ? lista.slice(0, limite) : lista

  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-club" aria-hidden="true">
              {icono}
            </span>
            <h3 className="font-body text-base font-bold text-ink">{titulo}</h3>
          </div>
          {partidos.length > 0 && (
            <button
              type="button"
              onClick={() => setCalendarioAbierto(true)}
              className="flex items-center gap-1 font-body text-sm font-medium text-club"
            >
              Ver todos
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        {lista.length === 0 ? (
          <EmptyState
            compacta
            icono={<span className="text-club">{icono}</span>}
            titulo="Sin partidos"
            descripcion="No hay partidos programados ni resultados todavía."
          />
        ) : (
          <div>
            {listaVisible.map((partido) => (
              <FilaPartido key={partido.id} partido={partido} onAbrir={() => setPartidoAbierto(partido)} />
            ))}
          </div>
        )}
      </div>

      {partidoAbierto &&
        (esPartidoFuturo(partidoAbierto) ? (
          <DetalleProximoPartidoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
        ) : (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
        ))}

      {calendarioAbierto && <DetalleCalendarioPartidosModal partidos={partidos} onCerrar={() => setCalendarioAbierto(false)} />}
    </>
  )
}

function esPartidoFuturo(partido: PartidoCalendarioDeportista): boolean {
  return !ESTADOS_NO_PROXIMOS.includes(partido.estado) && new Date(partido.fechaHora).getTime() >= Date.now()
}

function FilaPartido({ partido, onAbrir }: { partido: PartidoCalendarioDeportista; onAbrir: () => void }) {
  const fecha = new Date(partido.fechaHora)
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const diaNumero = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const instalacion = partido.esLocal ? [partido.pabellonNombre, partido.canchaNombre].filter(Boolean).join(' · ') : partido.lugar
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const gano = haySets && partido.setsFavor! > partido.setsContra!

  return (
    <button
      type="button"
      onClick={onAbrir}
      className="flex w-full items-center gap-3 border-b border-line py-3 text-left last:border-b-0 hover:bg-marfil"
    >
      <div className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-club/10 px-1 py-1 font-body text-xs leading-tight">
        <span className="text-club">{diaSemana}</span>
        <span className="text-base font-bold text-club">{diaNumero}</span>
        <span className="text-club">{mes}</span>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-body text-sm font-semibold text-ink">
          {partido.equipoNombre} vs {partido.rival}
        </p>
        {haySets ? (
          <p className={`mt-0.5 font-body text-xs font-bold ${gano ? 'text-club' : 'text-danger'}`}>
            {partido.setsFavor} - {partido.setsContra}
          </p>
        ) : (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-xs text-text-secondary">
            <span className="flex items-center gap-1">
              <Clock size={14} strokeWidth={2.5} aria-hidden="true" />
              {hora}
            </span>
            {instalacion && (
              <span className="flex items-center gap-1 truncate">
                <MapPin size={14} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
                {instalacion}
              </span>
            )}
          </p>
        )}
      </div>

      <span className={`shrink-0 rounded-full px-3 py-1 font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}>
        {etiquetaDe(TIPOS_LIGA, partido.tipoLiga)}
      </span>
    </button>
  )
}
