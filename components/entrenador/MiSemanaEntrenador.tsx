'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import { sumarDias } from '@/lib/zonaHoraria'
import type {
  DiaMiSemanaEntrenador,
  EventoMiSemanaEntrenador,
  MiSemanaEntrenador as DatosMiSemanaEntrenador,
} from '@/lib/entrenador/obtenerMiSemanaEntrenador'

type MiSemanaEntrenadorProps = {
  /** Semana inicial — `obtenerDashboardEntrenador().miSemana` (la actual). */
  semana: DatosMiSemanaEntrenador
  /** Server Action `cargarMiSemanaEntrenador` (app/entrenador/actions.ts); `null` si no se pudo cargar. */
  onCargarSemana: (inicioSemana: string) => Promise<DatosMiSemanaEntrenador | null>
}

const NOMBRES_DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const NOMBRES_DIA_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']

function diaSemanaDe(fecha: string): number {
  return new Date(`${fecha}T12:00:00`).getDay()
}

/** "22 SEP" */
function fechaCortaDe(fecha: string): string {
  return `${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1]}`
}

function activosDe(dia: DiaMiSemanaEntrenador): EventoMiSemanaEntrenador[] {
  return dia.eventos.filter((e) => !e.cancelado)
}

function textoEventos(n: number): string {
  return `${n} ${n === 1 ? 'evento' : 'eventos'}`
}

/**
 * Color del punto del día = tipo de evento (decisión explícita del usuario):
 * amarillo de competición si hay algún partido activo, verde del club si
 * solo hay entrenamientos, neutro si no hay actividad.
 */
function clasePuntoDe(eventosActivos: EventoMiSemanaEntrenador[]): string {
  if (eventosActivos.some((e) => e.tipo === 'partido')) return 'bg-competicion'
  if (eventosActivos.length > 0) return 'bg-club'
  return 'bg-line'
}

/**
 * Bloque "Mi semana" del nuevo dashboard de Entrenador (issue #533, mockup
 * public/components/miSemanaEntrenador.png). Entrega aislada, igual que el
 * resto de bloques de la épica #506: la monta la issue #525, a todo el ancho
 * de la parte inferior del dashboard. Sustituye a los antiguos "Accesos
 * rápidos".
 *
 * Una tarjeta por día (lunes-domingo) con el número de eventos activos de
 * todos los equipos del entrenador — los cancelados no cuentan, pero sí se
 * listan, marcados, en el detalle. Hoy va resaltado (borde `border-club`).
 * Pulsar un día abre su detalle en un `Modal` (hora, equipo y tipo de cada
 * evento). `‹`/`›` cambian de semana con `onCargarSemana`, sin recargar el
 * dashboard; "Ver calendario completo" lleva al Cuadrante en esa misma
 * semana. Ver docs/DESIGN.md §"MiSemanaEntrenador".
 */
export default function MiSemanaEntrenador({ semana: semanaInicial, onCargarSemana }: MiSemanaEntrenadorProps) {
  const [semana, setSemana] = useState(semanaInicial)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(false)
  const [diaAbierto, setDiaAbierto] = useState<DiaMiSemanaEntrenador | null>(null)

  async function irASemana(desplazamientoDias: number) {
    setCargando(true)
    setError(false)
    let nueva: DatosMiSemanaEntrenador | null = null
    try {
      nueva = await onCargarSemana(sumarDias(semana.inicioSemana, desplazamientoDias))
    } catch {
      nueva = null
    }
    if (nueva) setSemana(nueva)
    else setError(true)
    setCargando(false)
  }

  const botonFlecha = 'flex h-11 w-8 shrink-0 items-center justify-center text-ink hover:text-club disabled:opacity-40'

  return (
    <>
      <div className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <CalendarDays size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            <h3 className="font-body text-base font-bold text-ink">Mi semana</h3>
          </div>
          <Link
            href={`/entrenador/cuadrante?inicio=${semana.inicioSemana}`}
            className="flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
          >
            Ver calendario completo
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        <div className="flex items-center gap-1">
          <button type="button" onClick={() => irASemana(-7)} disabled={cargando} aria-label="Semana anterior" className={botonFlecha}>
            <ChevronLeft size={20} strokeWidth={1.75} />
          </button>
          <div className={`flex min-w-0 flex-1 gap-2 overflow-x-auto ${cargando ? 'opacity-60' : ''}`} aria-busy={cargando}>
            {semana.dias.map((dia) => (
              <TarjetaDia key={dia.fecha} dia={dia} onAbrir={() => setDiaAbierto(dia)} />
            ))}
          </div>
          <button type="button" onClick={() => irASemana(7)} disabled={cargando} aria-label="Semana siguiente" className={botonFlecha}>
            <ChevronRight size={20} strokeWidth={1.75} />
          </button>
        </div>

        {error && (
          <p role="alert" className="pt-3 font-body text-sm text-danger">
            No se pudo cargar la semana. Inténtalo de nuevo.
          </p>
        )}
      </div>

      {diaAbierto && <DetalleDiaModal dia={diaAbierto} onCerrar={() => setDiaAbierto(null)} />}
    </>
  )
}

function TarjetaDia({ dia, onAbrir }: { dia: DiaMiSemanaEntrenador; onAbrir: () => void }) {
  const activos = activosDe(dia)
  const diaSemana = diaSemanaDe(dia.fecha)

  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`${NOMBRES_DIA_LARGO[diaSemana]} ${fechaCortaDe(dia.fecha)}: ${textoEventos(activos.length)}`}
      aria-current={dia.esHoy ? 'date' : undefined}
      className={`flex min-w-[112px] flex-1 flex-col gap-1 rounded-lg bg-surface px-3 py-2 text-left hover:bg-marfil ${
        dia.esHoy ? 'border-2 border-club' : 'border border-line'
      }`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className={`font-body text-xs ${dia.esHoy ? 'text-club' : 'text-text-secondary'}`}>{NOMBRES_DIA_CORTO[diaSemana]}</span>
        {!dia.esHoy && <ChevronRight size={14} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />}
      </span>
      <span className={`font-body text-sm font-medium ${dia.esHoy ? 'text-club' : 'text-ink'}`}>{fechaCortaDe(dia.fecha)}</span>
      <span className="flex items-center gap-2 pt-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${clasePuntoDe(activos)}`} aria-hidden="true" />
        <span className={`font-body text-xs ${dia.esHoy ? 'text-club' : 'text-ink'}`}>{textoEventos(activos.length)}</span>
      </span>
    </button>
  )
}

function DetalleDiaModal({ dia, onCerrar }: { dia: DiaMiSemanaEntrenador; onCerrar: () => void }) {
  const titulo = `${NOMBRES_DIA_LARGO[diaSemanaDe(dia.fecha)]} ${fechaCortaDe(dia.fecha)}`

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="md">
      {dia.eventos.length === 0 ? (
        <EmptyState
          compacta
          icono={<CalendarDays size={32} className="text-club" />}
          titulo="Descanso"
          descripcion="Sin entrenamientos ni partidos este día."
        />
      ) : (
        <>
          <p className="pb-3 font-body text-sm text-text-secondary">{textoEventos(activosDe(dia).length)}</p>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {dia.eventos.map((evento, i) => (
              <FilaEvento key={evento.eventoId ?? `${evento.tipo}-${evento.horaInicio}-${i}`} evento={evento} />
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}

function FilaEvento({ evento }: { evento: EventoMiSemanaEntrenador }) {
  const esPartido = evento.tipo === 'partido'

  return (
    <li className={`flex items-center gap-3 px-3 py-2.5 ${evento.cancelado ? 'opacity-60' : ''}`}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${esPartido ? 'bg-competicion' : 'bg-club'}`} aria-hidden="true" />
      <span className="w-12 shrink-0 font-body text-sm font-semibold text-ink">{evento.horaInicio}</span>
      <span className="min-w-0 flex-1 font-body text-sm">
        <span className="font-semibold text-ink">{evento.equipoNombre}</span>
        <span className="text-text-secondary">
          {' · '}
          {esPartido ? `Partido${evento.rival ? ` vs ${evento.rival}` : ''}` : 'Entrenamiento'}
        </span>
      </span>
      {evento.cancelado && <StatusBadge label="Cancelado" tono="error" />}
    </li>
  )
}
