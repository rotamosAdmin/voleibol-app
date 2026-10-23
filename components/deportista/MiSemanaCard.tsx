'use client'

import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import WeekSelector from '@/components/ui/WeekSelector'
import EmptyState from '@/components/ui/EmptyState'
import type { DiaMiSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import DetalleProximoEntrenamientoModal from './DetalleProximoEntrenamientoModal'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import { diaSemanaDe } from '@/lib/zonaHoraria'

const NOMBRES_DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

type MiSemanaCardProps = {
  dias: DiaMiSemana[]
  rangoTexto: string
  onSemanaAnterior: () => void
  onSemanaSiguiente: () => void
  /** Feature #580: en la vista Familia la semana es la de un hijo, no "Mi semana". */
  titulo?: string
  /** Feature #580: se pasa tal cual al modal de detalle, ver `DetalleProximoEntrenamientoModal`. */
  deportistaId?: string
}

/**
 * Tarjeta "Mi semana" del Dashboard del Jugador — componente contractual,
 * ver mockup `docs/mockups/components/miSemana.png` (issue #439, épica #430). No
 * sustituye a `/deportista/calendario` (criterio de aceptación de la
 * issue): es un resumen compacto de 7 días, sin el detalle completo de cada
 * entrenamiento/partido que sí muestra `TrainingCard` en el calendario.
 *
 * El mockup solo enseña el caso "hoy con un entrenamiento activo": fondo
 * neutro (igual que un día sin eventos) con solo el texto de estado
 * coloreado. Decisión explícita del usuario (no cubierta por el mockup):
 * además de ese tratamiento, el día de "hoy" lleva un borde `border-club`
 * más grueso, para que se distinga también cuando no tiene ningún evento —
 * el mockup no muestra ningún otro indicador y no hay otro añadido.
 *
 * Un día con entrenamiento Y partido a la vez (decisión explícita del
 * usuario, caso tampoco cubierto por el mockup) divide la franja de estado
 * en dos mitades apiladas, cada una independientemente pulsable.
 *
 * Un evento cancelado (issue #439, decisión explícita del usuario) no se
 * oculta: el día se sigue mostrando teñido, con `opacity-60` y la etiqueta
 * cambiada a "Cancelado" en `text-danger` — mismo criterio que `TrainingCard`
 * en vez de un estado nuevo. No es pulsable: no hay nada que confirmar de
 * un evento que no va a ocurrir.
 *
 * El texto "Partido" usa el token `competicion`/`warning` (#F2C230) como
 * fondo, pero `text-ink` en vez de `text-competicion` para el texto: ese
 * amarillo institucional tiene muy poco contraste como color de texto
 * (~1.7:1, muy por debajo del mínimo de accesibilidad) — mismo criterio ya
 * establecido por `StatusBadge` para su tono `advertencia`
 * (`bg-competicion/20 text-ink`), no una excepción nueva.
 */
export default function MiSemanaCard({
  dias,
  rangoTexto,
  onSemanaAnterior,
  onSemanaSiguiente,
  titulo = 'Mi semana',
  deportistaId,
}: MiSemanaCardProps) {
  const [entrenamientoAbierto, setEntrenamientoAbierto] = useState<ProximoEntrenamientoDeportista | null>(null)
  const [partidoAbierto, setPartidoAbierto] = useState<ProximoPartidoDeportista | null>(null)

  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-2">
            <CalendarDays size={22} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            <h3 className="font-body text-base font-bold text-ink">{titulo}</h3>
          </div>
          <WeekSelector
            variante="compacta"
            rangoTexto={rangoTexto}
            onAnterior={onSemanaAnterior}
            onSiguiente={onSemanaSiguiente}
          />
        </div>

        {dias.length === 0 ? (
          <EmptyState
            compacta
            icono={<CalendarDays size={32} className="text-club" />}
            titulo="Sin equipo todavía"
            descripcion="Todavía no perteneces a ningún equipo."
          />
        ) : (
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {dias.map((dia) => (
              <DiaMiSemanaCelda
                key={dia.fecha}
                dia={dia}
                onAbrirEntrenamiento={() => dia.entrenamientoDetalle && setEntrenamientoAbierto(dia.entrenamientoDetalle)}
                onAbrirPartido={() => dia.partidoDetalle && setPartidoAbierto(dia.partidoDetalle)}
              />
            ))}
          </div>
        )}
      </div>

      {entrenamientoAbierto && (
        <DetalleProximoEntrenamientoModal
          entrenamiento={entrenamientoAbierto}
          onCerrar={() => setEntrenamientoAbierto(null)}
          deportistaId={deportistaId}
        />
      )}
      {partidoAbierto && (
        <DetalleProximoPartidoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} deportistaId={deportistaId} />
      )}
    </>
  )
}

function DiaMiSemanaCelda({
  dia,
  onAbrirEntrenamiento,
  onAbrirPartido,
}: {
  dia: DiaMiSemana
  onAbrirEntrenamiento: () => void
  onAbrirPartido: () => void
}) {
  const diaSemanaNum = diaSemanaDe(dia.fecha)
  const diaNumero = Number(dia.fecha.slice(8, 10))
  const hayAmbos = dia.entrenamientoEstado !== 'ninguno' && dia.partidoEstado !== 'ninguno'

  return (
    <div
      className={`flex min-h-[96px] flex-col overflow-hidden rounded-lg bg-marfil ${
        dia.esHoy ? 'border-2 border-club' : 'border border-line'
      }`}
    >
      <div className="flex flex-col items-center px-1 pt-2 pb-1.5 text-center">
        <span className="font-body text-xs text-text-secondary">{NOMBRES_DIA_CORTO[diaSemanaNum]}</span>
        <span className="font-body text-xl font-bold text-ink">{diaNumero}</span>
      </div>

      {hayAmbos ? (
        <div className="flex flex-1 flex-col">
          <FranjaEstado
            tipo="entrenamiento"
            estado={dia.entrenamientoEstado}
            etiqueta="Entreno"
            onClick={dia.entrenamientoEstado === 'activo' ? onAbrirEntrenamiento : undefined}
            compacta
          />
          <FranjaEstado
            tipo="partido"
            estado={dia.partidoEstado}
            etiqueta="Partido"
            onClick={dia.partidoEstado === 'activo' ? onAbrirPartido : undefined}
            compacta
          />
        </div>
      ) : dia.entrenamientoEstado !== 'ninguno' ? (
        <FranjaEstado
          tipo="entrenamiento"
          estado={dia.entrenamientoEstado}
          etiqueta="Entrenamiento"
          etiquetaCorta="Entreno"
          onClick={dia.entrenamientoEstado === 'activo' ? onAbrirEntrenamiento : undefined}
        />
      ) : dia.partidoEstado !== 'ninguno' ? (
        <FranjaEstado
          tipo="partido"
          estado={dia.partidoEstado}
          etiqueta="Partido"
          onClick={dia.partidoEstado === 'activo' ? onAbrirPartido : undefined}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center pb-2">
          <span className="font-body text-sm text-text-secondary">–</span>
        </div>
      )}
    </div>
  )
}

const CLASES_TIPO: Record<'entrenamiento' | 'partido', { fondo: string; texto: string }> = {
  entrenamiento: { fondo: 'bg-club/10', texto: 'text-club' },
  // El amarillo institucional (#F2C230) casi no se ve como color de texto —
  // se usa de fondo, con `text-ink` para la etiqueta (mismo criterio que
  // `StatusBadge` tono `advertencia`).
  partido: { fondo: 'bg-competicion/20', texto: 'text-ink' },
}

function FranjaEstado({
  tipo,
  estado,
  etiqueta,
  etiquetaCorta,
  onClick,
  compacta = false,
}: {
  tipo: 'entrenamiento' | 'partido'
  estado: DiaMiSemana['entrenamientoEstado']
  etiqueta: string
  /** Versión más corta para no desbordar la celda por debajo de `md:` (issue #439) — por defecto, la misma que `etiqueta`. */
  etiquetaCorta?: string
  onClick?: () => void
  compacta?: boolean
}) {
  const { fondo, texto } = CLASES_TIPO[tipo]
  const cancelado = estado === 'cancelado'
  const colorTexto = cancelado ? 'text-danger' : texto
  const clasesCorta = `break-words font-body text-[7px] font-semibold uppercase leading-tight ${colorTexto} md:hidden`
  const clasesLarga = `hidden break-words font-body text-[10px] font-semibold uppercase leading-tight tracking-wide md:inline ${colorTexto}`

  const contenido = cancelado ? (
    <>
      <span className={clasesCorta}>Cancel.</span>
      <span className={clasesLarga}>Cancelado</span>
    </>
  ) : (
    <>
      <span className={clasesCorta}>{etiquetaCorta ?? etiqueta}</span>
      <span className={clasesLarga}>{etiqueta}</span>
    </>
  )

  const clases = `flex flex-1 items-center justify-center px-1 text-center ${fondo} ${cancelado ? 'opacity-60' : ''}`

  if (!onClick) {
    return <div className={`${clases} ${compacta ? 'py-1' : 'py-2'}`}>{contenido}</div>
  }

  return (
    <button type="button" onClick={onClick} className={`${clases} ${compacta ? 'py-1' : 'py-2'} hover:brightness-95`}>
      {contenido}
    </button>
  )
}
