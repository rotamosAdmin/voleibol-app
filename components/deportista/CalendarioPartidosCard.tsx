'use client'

import { ReactNode, useState } from 'react'
import { ChevronRight, Clock, Hash, MapPin } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { claseTipoLiga, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from './DetallePartidoJugadoModal'
import DetalleCalendarioPartidosModal from './DetalleCalendarioPartidosModal'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import EnlaceActa from '@/components/partidos/EnlaceActa'

const ESTADOS_NO_PROXIMOS = ['cancelado', 'finalizado']

type CalendarioPartidosCardProps = {
  partidos: PartidoCalendarioDeportista[]
  /** "Tus próximos partidos" (mockup `misProximosPartidos.png`) o "Últimos resultados" — mismo componente, título/icono por props (issue #444, ampliado en la #488). */
  titulo: string
  icono: ReactNode
  /**
   * Recorta la lista visible en la tarjeta a los N primeros (issue #433,
   * dashboard: "Tus próximos partidos" muestra solo 2, "Últimos resultados"
   * los muestra todos) — se aplica después de decidir
   * próximos/históricos, nunca antes: si se recortara `partidos` de entrada
   * un `equipo` sin próximos perdería el fallback a históricos. "Ver
   * todos"/el modal de detalle siguen viendo la lista completa sin recorte.
   */
  limite?: number
  /**
   * Issue #488: sustituye "Calendario de partidos" en el dashboard por
   * "Últimos resultados" — en vez de próximos partidos con fallback a
   * históricos, muestra siempre los partidos ya jugados (más reciente
   * primero), nunca los próximos. Prop nueva en vez de un componente
   * aparte, mismo criterio ya fijado por la propia issue #444 para
   * "título"/"icono". Se propaga a `DetalleCalendarioPartidosModal` para
   * que "Ver todos" muestre también solo resultados.
   */
  soloResultados?: boolean
  /**
   * Issue #510: reserva altura para al menos N filas (vía `min-height` en el
   * contenedor de filas), aunque haya menos partidos que mostrar — deja
   * espacio en blanco al final en vez de que la tarjeta encoja. Sin mockup
   * propio: ajuste de aprovechamiento de espacio tras retirar
   * `AccesosRapidosCard` de la columna izquierda, no una pieza del mockup de
   * la #444. `ALTURA_FILA_PX`/`ALTURA_FILA_EXTRA_PX` son una estimación de la
   * altura real de `FilaPartido` (medida en `/design-system`), no un valor
   * de mockup.
   */
  filasMinimas?: number
  /**
   * Issue #532 (`ProximosPartidosEntrenador`): el detalle de un partido
   * futuro (desde la fila o desde "Ver todos") se abre sin "¿Asistirás?" —
   * la asistencia es del deportista, no del entrenador.
   */
  sinAsistencia?: boolean
  /** Issue #532: texto del enlace al calendario completo (mockup `proximosPartidosEntrenador.png`: "Ver todas"). */
  textoVerTodos?: string
  /** Feature #580: se pasa tal cual al modal de detalle, ver `DetalleProximoEntrenamientoModal`. */
  deportistaId?: string
  /**
   * Feature #546 (`ProximosPartidosEntrenador`): contenido extra del detalle
   * de un partido futuro abierto `sinAsistencia` — la convocatoria del
   * entrenador. Se propaga también a "Ver todos".
   */
  pieDetalleProximo?: (partido: PartidoCalendarioDeportista) => ReactNode
}

// Altura aproximada de una fila de una sola línea de detalle (hora/lugar) y
// el extra que añade una segunda línea (desglose por set en un resultado).
// Ver `filasMinimas` arriba.
const ALTURA_FILA_PX = 76
const ALTURA_FILA_EXTRA_PX = 20

/**
 * Tarjeta "Calendario de partidos" del Dashboard del Jugador — componente
 * contractual, ver mockups `docs/mockups/components/misProximosPartidos.png` y
 * `docs/mockups/components/calendarioPartidos.png` (issue #444, épica #430): la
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
 * (`claseTipoLiga`) en vez de esa distinción literal — no existe en
 * `partidos` (decisión explícita del usuario, mismo criterio ya fijado para
 * `ProximoPartidoCard`/`BloqueProximosPartidos`/`DetalleProximoPartidoModal`,
 * ver docs/pantallas/deportista-familia.md). El texto del badge (issue
 * #538, `etiquetaTipoPartido`) prefiere el `tipoCompeticion` real de la
 * competición sincronizada enlazada, si la hay, sobre esa etiqueta genérica
 * — necesario para distinguir entre sí partidos de un mismo equipo que
 * compite en más de una competición; el color sigue viniendo de `tipoLiga`
 * en cualquier caso.
 *
 * Regla de la propia issue #444 ("solo tiene sentido si existe calendario de
 * partidos... si no lo hay, aparecerán solo los resultados históricos"):
 * sin `soloResultados`, muestra los próximos partidos no cancelados; si no
 * hay ninguno, cae a los resultados ya jugados (más reciente primero) — sin
 * mockup propio para ese estado, mismo criterio de fila a mano que el resto
 * de la tarjeta. Con `soloResultados` (issue #488, tarjeta "Últimos
 * resultados" del dashboard) siempre muestra los resultados ya jugados,
 * nunca los próximos. Sin ningún partido en ninguno de los dos casos,
 * `EmptyState`. Issue #488, sin mockup propio para ninguna de las dos (piezas
 * nuevas sobre la composición ya fijada por el mockup de la #444, no una
 * reinterpretación de ella): en un partido jugado con `detalleSets`, una
 * segunda línea bajo el marcador muestra el desglose por set
 * (`lib/formatearDetalleSets.ts`); con `jornada` conocida, en un próximo va
 * junto a hora/instalación (icono `Hash`), y en uno jugado antepuesta al
 * nombre de los equipos ("Jornada 1 · Equipo vs Rival", en gris — ajuste
 * tras el primer intento, que la dejaba al final del marcador y no quedaba
 * bien).
 *
 * "Ver todos" abre `DetalleCalendarioPartidosModal` con el calendario
 * completo de la temporada (mockup `detalleCalendarioPartidos.png`). Cada
 * fila abre el detalle del partido: `DetalleProximoPartidoModal` tal cual
 * (con asistencia) si es futuro, o `DetallePartidoJugadoModal` de solo
 * lectura (con resultado) si ya se jugó — mismo criterio en las dos listas
 * de este componente y en el modal de calendario completo.
 */
export default function CalendarioPartidosCard({
  partidos,
  titulo,
  icono,
  limite,
  soloResultados,
  filasMinimas,
  sinAsistencia,
  textoVerTodos = 'Ver todos',
  deportistaId,
  pieDetalleProximo,
}: CalendarioPartidosCardProps) {
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoCalendarioDeportista | null>(null)
  const [calendarioAbierto, setCalendarioAbierto] = useState(false)
  // Fija "ahora" al montar (lazy init de useState) en vez de leer Date.now()
  // directamente en el cuerpo del componente — regla de pureza de React: el
  // render no puede depender de una llamada impura que cambie entre
  // renders.
  const [ahora] = useState(() => Date.now())

  const proximos = partidos.filter((p) => !ESTADOS_NO_PROXIMOS.includes(p.estado) && new Date(p.fechaHora).getTime() >= ahora)
  const historicos = partidos.filter((p) => p.estado === 'finalizado').slice().reverse()
  const lista = soloResultados ? historicos : proximos.length > 0 ? proximos : historicos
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
              {textoVerTodos}
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        {lista.length === 0 ? (
          <EmptyState
            compacta
            icono={<span className="text-club">{icono}</span>}
            titulo={soloResultados ? 'Sin resultados' : 'Sin partidos'}
            descripcion={soloResultados ? 'Todavía no hay resultados de partidos jugados.' : 'No hay partidos programados ni resultados todavía.'}
          />
        ) : (
          <div style={filasMinimas ? { minHeight: filasMinimas * ALTURA_FILA_PX + ALTURA_FILA_EXTRA_PX } : undefined}>
            {listaVisible.map((partido) => (
              <FilaPartido key={partido.id} partido={partido} onAbrir={() => setPartidoAbierto(partido)} />
            ))}
          </div>
        )}
      </div>

      {partidoAbierto &&
        (esPartidoFuturo(partidoAbierto) ? (
          <DetalleProximoPartidoModal
            partido={partidoAbierto}
            onCerrar={() => setPartidoAbierto(null)}
            sinAsistencia={sinAsistencia}
            deportistaId={deportistaId}
            pie={pieDetalleProximo?.(partidoAbierto)}
          />
        ) : (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
        ))}

      {calendarioAbierto && (
        <DetalleCalendarioPartidosModal
          partidos={partidos}
          onCerrar={() => setCalendarioAbierto(false)}
          soloResultados={soloResultados}
          sinAsistencia={sinAsistencia}
          deportistaId={deportistaId}
          pieDetalleProximo={pieDetalleProximo}
        />
      )}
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
  const hora = partido.fechaPorConfirmar
    ? TEXTO_FECHA_POR_CONFIRMAR
    : fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const instalacion = textoLugarPartido(partido)
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const gano = haySets && partido.setsFavor! > partido.setsContra!
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  return (
    // Feature #860: el acta es un enlace, así que va al lado del botón de la fila, no dentro.
    <div className="flex items-center gap-1 border-b border-line last:border-b-0 hover:bg-marfil">
    <button type="button" onClick={onAbrir} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
      <div className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-club/10 px-1 py-1 font-body text-xs leading-tight">
        {/* Feature #743: sin programar, la fecha de su jornada (la hora dice "por confirmar"). */}
        <span className="text-club">{diaSemana}</span>
        <span className="text-base font-bold text-club">{diaNumero}</span>
        <span className="text-club">{mes}</span>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-body text-sm font-semibold text-ink">
          {haySets && partido.jornada && <span className="font-normal text-text-secondary">Jornada {partido.jornada} · </span>}
          {textoEnfrentamiento(partido)}
        </p>
        {haySets ? (
          <>
            <p className={`mt-0.5 font-body text-xs font-bold ${gano ? 'text-club' : 'text-danger'}`}>
              {partido.setsFavor} - {partido.setsContra}
              {partido.resultadoManual && <span className="font-normal text-text-secondary"> · manual</span>}
            </p>
            {detalleSetsTexto && <p className="mt-0.5 truncate font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
          </>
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
            {partido.jornada && (
              <span className="flex items-center gap-1">
                <Hash size={14} strokeWidth={2.5} aria-hidden="true" />
                Jornada {partido.jornada}
              </span>
            )}
          </p>
        )}
      </div>

      <span
        className={`max-w-[8rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
      >
        {etiquetaTipoPartido(partido)}
      </span>
    </button>
    {haySets && <EnlaceActa url={partido.actaUrl} actaLiga={partido.actaLiga} />}
    </div>
  )
}
