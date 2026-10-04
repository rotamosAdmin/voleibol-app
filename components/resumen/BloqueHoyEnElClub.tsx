'use client'

import { useState } from 'react'
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import type { AgendaHoyEntrada, AgendaHoyTipo } from '@/lib/resumen/obtenerAgendaHoy'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

type BloqueHoyEnElClubProps = {
  fechaLarga: string
  entradas: AgendaHoyEntrada[]
  hrefCuadrante: string
  /** Alto explícito en px, calculado por `ResumenGridPrincipal` (issue #427) para igualar la columna derecha del Resumen. Sin definir: alto natural (móvil, o antes de que corra esa medición). */
  alturaMaxima?: number
}

const ETIQUETA_TIPO: Record<AgendaHoyTipo, string> = {
  entrenamiento: 'Entrenamiento',
  partido: 'Partido',
  cancelado: 'Cancelado',
}

const TONO_TIPO: Record<AgendaHoyTipo, 'exito' | 'advertencia' | 'error'> = {
  entrenamiento: 'exito',
  partido: 'advertencia',
  cancelado: 'error',
}

const BARRA_TIPO: Record<AgendaHoyTipo, string> = {
  entrenamiento: 'bg-success',
  partido: 'bg-competicion',
  cancelado: 'bg-danger',
}

/**
 * Bloque "Hoy en el club" del Resumen de Administración — componente
 * contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/hoyEnElClub.png` (issue #380). Cabecera propia (no
 * `InfoBlock`): el título va en Inter, sin mayúsculas — a diferencia del
 * resto de cabeceras del sistema (Oswald/mayúsculas), así lo pide el
 * mockup y el resto de bloques de Resumen sigue el mismo criterio más
 * ligero (KpiCard, issue #379). No sustituye al Cuadrante, solo lo resume
 * (issue #380): el CTA final enlaza a `/admin/cuadrante`, que ya resalta
 * "Hoy" con `StatusBadge` (ver `lib/calendario/obtenerSemanaEntrenamientos.tsx`).
 *
 * Issue #615: las filas de partido (no canceladas) sí navegan — abren el
 * detalle de partido de Deportista tal cual: `DetallePartidoJugadoModal` si
 * está finalizado, `DetalleProximoPartidoModal` sin "¿Asistirás?" en
 * cualquier otro estado. Un partido finalizado sustituye la línea del lugar
 * por el marcador en sets (y su desglose), mismo criterio visual que la
 * fila de resultados de `CalendarioPartidosCard`, y su badge pasa a
 * "Finalizado". Entrenamientos y cancelados siguen sin navegación.
 */
export default function BloqueHoyEnElClub({ fechaLarga, entradas, hrefCuadrante, alturaMaxima }: BloqueHoyEnElClubProps) {
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoCalendarioDeportista | null>(null)

  return (
    <>
      <div
        className="flex flex-col rounded-lg border border-line bg-surface p-4 md:p-6"
        style={alturaMaxima !== undefined ? { height: alturaMaxima } : undefined}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-club text-white" aria-hidden="true">
              <CalendarDays size={20} strokeWidth={1.75} />
            </span>
            <h3 className="font-body text-base font-bold text-ink">Hoy en el club</h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-body text-sm text-text-secondary">{fechaLarga}</span>
            <StatusBadge label={`${entradas.length} ${entradas.length === 1 ? 'sesión' : 'sesiones'}`} tono="exito" />
          </div>
        </div>

        {/* flex-1 + min-h-0 + overflow-y-auto: dentro del alto explícito que
            fija `alturaMaxima` (issue #427, ver `ResumenGridPrincipal`), la
            lista ocupa el espacio disponible y hace scroll si las sesiones de
            hoy no caben — la cabecera y el CTA de abajo quedan fijos. */}
        <div className={entradas.length === 0 ? 'flex-1' : '-mx-1 min-h-0 flex-1 overflow-y-auto px-1'}>
          {entradas.length === 0 ? (
            <EmptyState
              compacta
              icono={<CalendarDays size={32} className="text-club" />}
              titulo="Sin actividad hoy"
              descripcion="No hay entrenamientos ni partidos programados para hoy."
            />
          ) : (
            entradas.map((entrada) => (
              <FilaEntrada key={entrada.id} entrada={entrada} onAbrirPartido={setPartidoAbierto} />
            ))
          )}
        </div>

        {/* mt-1/-mb-3/min-h-11: área táctil ≥44px (issue #399) sin mover el
            texto — el padding vertical que crea la altura se compensa con
            margen negativo para que el hueco visible antes/después del
            enlace siga siendo el mismo que con el `mt-4` original. */}
        <a
          href={hrefCuadrante}
          className="mt-1 -mb-3 flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
        >
          Ver todo el cuadrante de hoy
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      {partidoAbierto &&
        (partidoAbierto.estado === 'finalizado' ? (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} />
        ) : (
          <DetalleProximoPartidoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} sinAsistencia />
        ))}
    </>
  )
}

function FilaEntrada({
  entrada,
  onAbrirPartido,
}: {
  entrada: AgendaHoyEntrada
  onAbrirPartido: (partido: PartidoCalendarioDeportista) => void
}) {
  const partido = entrada.tipo === 'partido' ? entrada.partido : undefined
  const finalizado = partido?.estado === 'finalizado'

  const contenido = (
    <>
      <div className="flex w-12 shrink-0 flex-col font-body text-xs leading-tight">
        <span className="font-semibold text-ink">{entrada.horaInicio}</span>
        <span className="text-text-secondary">{entrada.horaFin}</span>
      </div>

      <span className={`h-8 w-1.5 shrink-0 rounded-full ${BARRA_TIPO[entrada.tipo]}`} aria-hidden="true" />

      <div className="min-w-0 flex-1">
        <p className="truncate font-body text-sm font-semibold text-ink">
          {entrada.equipoNombre} · {entrada.detalle}
        </p>
        {finalizado ? (
          <Marcador partido={partido!} />
        ) : (
          entrada.lugar && (
            <p className="mt-0.5 flex items-center gap-1 truncate font-body text-xs text-text-secondary">
              <MapPin size={14} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
              {entrada.lugar}
            </p>
          )
        )}
      </div>

      {finalizado ? (
        <StatusBadge label={ETIQUETA_ESTADO_PARTIDO.finalizado} tono={TONO_ESTADO_PARTIDO.finalizado} />
      ) : (
        <StatusBadge label={ETIQUETA_TIPO[entrada.tipo]} tono={TONO_TIPO[entrada.tipo]} />
      )}
      {/* En entrenamientos y cancelados es solo visual, como en el mockup (issue #380); en partidos abre el detalle (issue #615). */}
      <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
    </>
  )

  if (partido) {
    return (
      <button
        type="button"
        onClick={() => onAbrirPartido(partido)}
        className="flex w-full items-center gap-3 border-b border-line py-3 text-left last:border-b-0 hover:bg-marfil"
      >
        {contenido}
      </button>
    )
  }

  return <div className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">{contenido}</div>
}

/** Resultado de un partido finalizado (issue #615) — mismo criterio que la fila de resultados de `CalendarioPartidosCard`: verde si se ganó, rojo si no, "—" sin marcador (partido manual: los sets solo llegan por sincronización). */
function Marcador({ partido }: { partido: PartidoCalendarioDeportista }) {
  if (partido.setsFavor === null || partido.setsContra === null) {
    return <p className="mt-0.5 font-body text-xs font-bold text-text-secondary">—</p>
  }

  const gano = partido.setsFavor > partido.setsContra
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  return (
    <>
      <p className={`mt-0.5 font-body text-xs font-bold ${gano ? 'text-club' : 'text-danger'}`}>
        {partido.setsFavor} - {partido.setsContra}
      </p>
      {detalleSetsTexto && <p className="mt-0.5 truncate font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
    </>
  )
}
