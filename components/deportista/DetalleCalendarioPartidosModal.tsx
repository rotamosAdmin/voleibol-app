'use client'

import { ReactNode, useState } from 'react'
import { ChevronLeft, ChevronRight, Clock, Hash, MapPin, Shield } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import SegmentTabs from '@/components/ui/SegmentTabs'
import EmptyState from '@/components/ui/EmptyState'
import { claseTipoLiga, claveTipoPartido, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from './DetallePartidoJugadoModal'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import EnlaceActa from '@/components/partidos/EnlaceActa'

const ESTADOS_NO_PROXIMOS = ['cancelado', 'finalizado']

type DetalleCalendarioPartidosModalProps = {
  partidos: PartidoCalendarioDeportista[]
  onCerrar: () => void
  /** Issue #488: propagado desde `CalendarioPartidosCard` — acota la lista a solo partidos `finalizado`, sin mostrar próximos ni cancelados. */
  soloResultados?: boolean
  /** Issue #532: propagado desde `CalendarioPartidosCard` a `DetalleProximoPartidoModal` (detalle sin "¿Asistirás?", vista Entrenador). */
  sinAsistencia?: boolean
  /** Feature #580: se pasa tal cual al modal de detalle, ver `DetalleProximoEntrenamientoModal`. */
  deportistaId?: string
  /** Feature #546: propagado desde `CalendarioPartidosCard` como `pie` de `DetalleProximoPartidoModal`. */
  pieDetalleProximo?: (partido: PartidoCalendarioDeportista) => ReactNode
}

/**
 * Modal "Ver todos" de `CalendarioPartidosCard` — componente contractual,
 * ver mockup `docs/mockups/components/detalleCalendarioPartidos.png` (issue #444,
 * épica #430). Reutiliza `Modal` sin su `titulo` estándar, mismo criterio
 * que el resto de modales de detalle de la épica.
 *
 * Pestañas "Todos"/tipo de liga: el mockup las rotula "Todos"/"Liga"/
 * "Amistoso", distinción que no existe en `partidos` — mismo criterio que el
 * badge de cada fila (decisión explícita del usuario, ver
 * docs/pantallas/deportista-familia.md): "Todos" + un tab por cada `tipoLiga` presente
 * entre los partidos del deportista (`SegmentTabs` variante `pildora`, ya
 * usada así en el propio mockup con "Todos" resaltado en verde). Issue #538:
 * la clave/etiqueta de cada tab (y el filtro) pasan por
 * `claveTipoPartido`/`etiquetaTipoPartido` en vez de `tipoLiga` a pelo — con
 * competición sincronizada enlazada, agrupa por su `tipoCompeticion` real,
 * así que un equipo en dos competiciones distintas (mismo `tipoLiga`) ya
 * aparece como dos tabs separados en vez de mezclarse en uno solo.
 *
 * Navegación por mes ("< Septiembre 2025 >"): sin componente reutilizable
 * para esto (`WeekSelector` es semánticamente de semanas, con aria-labels
 * fijos) — construida a mano, mismo criterio que `TablaClasificacionCompacta`/
 * `ListaResultadosCompacta`. Empieza en el mes actual (zona del club).
 *
 * Partidos `cancelado` sí se muestran aquí (a diferencia de
 * `CalendarioPartidosCard`, que los oculta del todo): es el calendario
 * completo de temporada, no un resumen de "próximos" — mismo criterio que
 * `MiSemanaCard`/`TrainingCard` con un evento cancelado (atenuado,
 * etiquetado "Cancelado", no pulsable: nada que confirmar de un partido que
 * no va a ocurrir). Con `soloResultados` (issue #488) esto no aplica: la
 * lista de partida ya se acota a `finalizado` antes de nada, así que nunca
 * hay un `cancelado` ni un próximo que mostrar.
 *
 * Issue #488 (sin mockup propio, pieza nueva sobre la composición ya fijada
 * por el mockup de la #444): en una fila jugada con `detalleSets`, una
 * línea bajo el nombre muestra el desglose por set
 * (`lib/formatearDetalleSets.ts`). Con `jornada` conocida: en una fila
 * próxima (no cancelada) va junto a hora/instalación (icono `Hash`); en una
 * jugada va antepuesta al nombre de los equipos, en gris (ajuste tras el
 * primer intento, que la dejaba junto al desglose por set y no quedaba
 * bien).
 *
 * Cada fila no cancelada abre el detalle del partido: `DetalleProximoPartidoModal`
 * si es futuro, `DetallePartidoJugadoModal` de solo lectura si ya se jugó —
 * mismo criterio que `CalendarioPartidosCard`.
 */
export default function DetalleCalendarioPartidosModal({
  partidos,
  onCerrar,
  soloResultados,
  sinAsistencia,
  deportistaId,
  pieDetalleProximo,
}: DetalleCalendarioPartidosModalProps) {
  const { fechaISO } = fechaHoyEnZonaClub()
  const [mesActivo, setMesActivo] = useState(fechaISO.slice(0, 7))
  const [pestanaActiva, setPestanaActiva] = useState('todos')
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoCalendarioDeportista | null>(null)

  const partidosBase = soloResultados ? partidos.filter((p) => p.estado === 'finalizado') : partidos
  const gruposPresentes = new Map<string, string>()
  for (const p of partidosBase) {
    const clave = claveTipoPartido(p)
    if (clave && !gruposPresentes.has(clave)) gruposPresentes.set(clave, etiquetaTipoPartido(p))
  }
  const pestanas = [{ id: 'todos', etiqueta: 'Todos' }, ...Array.from(gruposPresentes, ([id, etiqueta]) => ({ id, etiqueta }))]

  const partidosDelMes = partidosBase
    .filter((p) => mesDe(p.fechaHora) === mesActivo)
    .filter((p) => pestanaActiva === 'todos' || claveTipoPartido(p) === pestanaActiva)

  return (
    <Modal onCerrar={onCerrar} conCerrar>
      {pestanas.length > 1 && (
        <div className="pr-8">
          <SegmentTabs opciones={pestanas} activa={pestanaActiva} onCambiar={setPestanaActiva} variante="pildora" />
        </div>
      )}

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setMesActivo((mes) => sumarMeses(mes, -1))}
          aria-label="Mes anterior"
          className="flex h-8 w-8 items-center justify-center text-ink hover:text-club"
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        <span className="min-w-[10rem] text-center font-body text-sm font-bold text-ink">{formatearMesAnio(mesActivo)}</span>
        <button
          type="button"
          onClick={() => setMesActivo((mes) => sumarMeses(mes, 1))}
          aria-label="Mes siguiente"
          className="flex h-8 w-8 items-center justify-center text-ink hover:text-club"
        >
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
      </div>

      <div className="mt-4 max-h-96 overflow-y-auto">
        {partidosDelMes.length === 0 ? (
          <EmptyState
            compacta
            icono={<Shield size={32} className="text-club" aria-hidden="true" />}
            titulo={soloResultados ? 'Sin resultados' : 'Sin partidos'}
            descripcion={soloResultados ? 'No hay resultados este mes.' : 'No hay partidos este mes.'}
          />
        ) : (
          partidosDelMes.map((partido) => (
            <FilaCalendario key={partido.id} partido={partido} onAbrir={() => setPartidoAbierto(partido)} />
          ))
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
    </Modal>
  )
}

function esPartidoFuturo(partido: PartidoCalendarioDeportista): boolean {
  return !ESTADOS_NO_PROXIMOS.includes(partido.estado) && new Date(partido.fechaHora).getTime() >= Date.now()
}

/** "YYYY-MM" de una fecha/hora ISO, en la zona del club. */
function mesDe(fechaHoraISO: string): string {
  const partes = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Madrid' }).formatToParts(
    new Date(fechaHoraISO)
  )
  const obtener = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''
  return `${obtener('year')}-${obtener('month')}`
}

function sumarMeses(mesISO: string, n: number): string {
  const fecha = new Date(`${mesISO}-01T12:00:00`)
  fecha.setMonth(fecha.getMonth() + n)
  return fecha.toISOString().slice(0, 7)
}

function formatearMesAnio(mesISO: string): string {
  const fecha = new Date(`${mesISO}-01T12:00:00`)
  const mes = fecha.toLocaleDateString('es-ES', { month: 'long', timeZone: 'Europe/Madrid' })
  const anio = fecha.toLocaleDateString('es-ES', { year: 'numeric', timeZone: 'Europe/Madrid' })
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${anio}`
}

function FilaCalendario({ partido, onAbrir }: { partido: PartidoCalendarioDeportista; onAbrir: () => void }) {
  const cancelado = partido.estado === 'cancelado'
  const fecha = new Date(partido.fechaHora)
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3)
  const diaNumero = fecha.toLocaleDateString('es-ES', { day: 'numeric', timeZone: 'Europe/Madrid' })
  const hora = partido.fechaPorConfirmar
    ? TEXTO_FECHA_POR_CONFIRMAR
    : fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const instalacion = textoLugarPartido(partido)
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const gano = haySets && partido.setsFavor! > partido.setsContra!
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  const contenido = (
    <>
      <div className="flex w-10 shrink-0 flex-col items-center pt-0.5 font-body text-xs leading-tight">
        {/* Feature #743: sin programar, la fecha de su jornada (la hora dice "por confirmar"). */}
        <span className="text-text-secondary">{diaSemana}</span>
        <span className="text-base font-bold text-ink">{diaNumero}</span>
      </div>

      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          cancelado ? 'bg-line/40 text-text-secondary' : 'bg-club/10 text-club'
        }`}
        aria-hidden="true"
      >
        <Shield size={18} strokeWidth={1.75} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          {cancelado ? (
            <span className="font-body text-sm font-bold text-danger">Cancelado</span>
          ) : (
            <span className={`font-body text-sm font-bold ${!haySets ? 'text-text-secondary' : gano ? 'text-club' : 'text-danger'}`}>
              {haySets ? `${partido.setsFavor} - ${partido.setsContra}` : '- - -'}
              {haySets && partido.resultadoManual && <span className="font-normal text-text-secondary"> · manual</span>}
            </span>
          )}
          <span
            className={`max-w-[8rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
          >
            {etiquetaTipoPartido(partido)}
          </span>
        </div>
        <p className="truncate font-body text-sm text-ink">
          {haySets && partido.jornada && <span className="text-text-secondary">Jornada {partido.jornada} · </span>}
          {textoEnfrentamiento(partido)}
        </p>
        {haySets && detalleSetsTexto && <p className="mt-0.5 truncate font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
        {!haySets && !cancelado && (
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
    </>
  )

  if (cancelado) {
    return <div className="flex items-start gap-3 border-b border-line py-3 opacity-60 last:border-b-0">{contenido}</div>
  }

  return (
    // Feature #860: el acta es un enlace, así que va al lado del botón de la fila, no dentro.
    <div className="flex items-start gap-1 border-b border-line last:border-b-0 hover:bg-marfil">
      <button type="button" onClick={onAbrir} className="flex min-w-0 flex-1 items-start gap-3 py-3 text-left">
        {contenido}
      </button>
      {haySets && <EnlaceActa url={partido.actaUrl} actaLiga={partido.actaLiga} className="mt-2" />}
    </div>
  )
}
