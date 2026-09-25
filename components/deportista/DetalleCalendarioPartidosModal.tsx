'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, Clock, MapPin, Shield } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import SegmentTabs from '@/components/ui/SegmentTabs'
import EmptyState from '@/components/ui/EmptyState'
import { claseTipoLiga, etiquetaDe, TIPOS_LIGA } from '@/lib/clasificacionEquipos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from './DetallePartidoJugadoModal'

const ESTADOS_NO_PROXIMOS = ['cancelado', 'finalizado']

type DetalleCalendarioPartidosModalProps = {
  partidos: PartidoCalendarioDeportista[]
  onCerrar: () => void
}

/**
 * Modal "Ver todos" de `CalendarioPartidosCard` — componente contractual,
 * ver mockup `public/components/detalleCalendarioPartidos.png` (issue #444,
 * épica #430). Reutiliza `Modal` sin su `titulo` estándar, mismo criterio
 * que el resto de modales de detalle de la épica.
 *
 * Pestañas "Todos"/tipo de liga: el mockup las rotula "Todos"/"Liga"/
 * "Amistoso", distinción que no existe en `partidos` — mismo criterio que el
 * badge de cada fila (decisión explícita del usuario, ver docs/DESIGN.md
 * §"Deportista (épica #430)"): "Todos" + un tab por cada `tipoLiga` presente
 * entre los partidos del deportista (`SegmentTabs` variante `pildora`, ya
 * usada así en el propio mockup con "Todos" resaltado en verde).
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
 * no va a ocurrir).
 *
 * Cada fila no cancelada abre el detalle del partido: `DetalleProximoPartidoModal`
 * si es futuro, `DetallePartidoJugadoModal` de solo lectura si ya se jugó —
 * mismo criterio que `CalendarioPartidosCard`.
 */
export default function DetalleCalendarioPartidosModal({ partidos, onCerrar }: DetalleCalendarioPartidosModalProps) {
  const { fechaISO } = fechaHoyEnZonaClub()
  const [mesActivo, setMesActivo] = useState(fechaISO.slice(0, 7))
  const [pestanaActiva, setPestanaActiva] = useState('todos')
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoCalendarioDeportista | null>(null)

  const tiposPresentes = Array.from(new Set(partidos.map((p) => p.tipoLiga).filter((t): t is string => !!t)))
  const pestanas = [{ id: 'todos', etiqueta: 'Todos' }, ...tiposPresentes.map((t) => ({ id: t, etiqueta: etiquetaDe(TIPOS_LIGA, t) }))]

  const partidosDelMes = partidos
    .filter((p) => mesDe(p.fechaHora) === mesActivo)
    .filter((p) => pestanaActiva === 'todos' || p.tipoLiga === pestanaActiva)

  return (
    <Modal onCerrar={onCerrar}>
      {pestanas.length > 1 && (
        <SegmentTabs opciones={pestanas} activa={pestanaActiva} onCambiar={setPestanaActiva} variante="pildora" />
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
            titulo="Sin partidos"
            descripcion="No hay partidos este mes."
          />
        ) : (
          partidosDelMes.map((partido) => (
            <FilaCalendario key={partido.id} partido={partido} onAbrir={() => setPartidoAbierto(partido)} />
          ))
        )}
      </div>

      {partidoAbierto &&
        (esPartidoFuturo(partidoAbierto) ? (
          <DetalleProximoPartidoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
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
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const instalacion = partido.esLocal ? [partido.pabellonNombre, partido.canchaNombre].filter(Boolean).join(' · ') : partido.lugar
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const gano = haySets && partido.setsFavor! > partido.setsContra!

  const contenido = (
    <>
      <div className="flex w-10 shrink-0 flex-col items-center pt-0.5 font-body text-xs leading-tight">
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
            </span>
          )}
          <span className={`shrink-0 rounded-full px-3 py-1 font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}>
            {etiquetaDe(TIPOS_LIGA, partido.tipoLiga)}
          </span>
        </div>
        <p className="truncate font-body text-sm text-ink">
          {partido.equipoNombre} vs {partido.rival}
        </p>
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
          </p>
        )}
      </div>
    </>
  )

  if (cancelado) {
    return <div className="flex items-start gap-3 border-b border-line py-3 opacity-60 last:border-b-0">{contenido}</div>
  }

  return (
    <button type="button" onClick={onAbrir} className="flex w-full items-start gap-3 border-b border-line py-3 text-left last:border-b-0 hover:bg-marfil">
      {contenido}
    </button>
  )
}
