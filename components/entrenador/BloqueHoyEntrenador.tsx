import { ReactNode } from 'react'
import { CalendarDays } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import TrainingCard from '@/components/ui/TrainingCard'

export type EntradaHoyEntrenador = {
  id: string
  /** `undefined` cuando la fila no navega a ningún sitio (p. ej. cancelada) — igual que hoy en app/entrenador/page.tsx. */
  href?: string
  tipoEtiqueta: 'Entrenamiento' | 'Partido'
  horaInicio: string
  horaFin: string
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  /** "Entrenador: Nombre" — mismo dato y formato que ya usa app/entrenador/page.tsx. */
  entrenadorEtiqueta: string
  /** Pastilla de reasignación (Lleva:/Reasignado a/Sustituyes a/Entrenador temporal) — mismo slot y lógica que TrainingCard `contenidoExtra` ya tiene hoy. */
  contenidoExtra?: ReactNode
  /** `StatusBadge` con el estado pendiente/en curso/finalizado/cancelado, igual que hoy. */
  estadoBadge: ReactNode
  /** Franja lateral por tipo de liga — `coloresTipoLiga(tipo_liga).borde`, igual que hoy. */
  colorBorde: string
  esPuntual?: boolean
  cancelada?: boolean
  motivoCancelacion?: string | null
  /** Botón de cancelar (Trash2) o deshacer cancelación — mismo slot que TrainingCard `acciones` ya tiene hoy. */
  acciones?: ReactNode
}

type BloqueHoyEntrenadorProps = {
  entradas: EntradaHoyEntrenador[]
  /**
   * Enlaces bajo la lista (issue #525): "Ver todo lo de hoy (incluidos los
   * finalizados)" y "como segundo entrenador" — misma lógica (`?todas=1`,
   * `?segundo=1`) que ya tenía Inicio del Entrenador antes del rediseño.
   */
  pie?: ReactNode
}

/**
 * Bloque "Entrenamientos y partidos de hoy" del nuevo dashboard de
 * Entrenador — componente contractual, ver docs/DESIGN.md §7
 * "BloqueHoyEntrenador", mockup `public/components/staffHoy.png` y
 * `public/Mocks/Staff/VentanaEntrenador_Desktop.png` (issue #526).
 *
 * Montado en `app/entrenador/page.tsx` por la issue #525 (antes, entrega
 * aislada en /design-system). El título grande "Hoy" y la fecha
 * (PageHeader) son de la página y no viven aquí.
 */
export default function BloqueHoyEntrenador({ entradas, pie }: BloqueHoyEntrenadorProps) {
  return (
    <div className="flex flex-col rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-club text-white" aria-hidden="true">
            <CalendarDays size={20} strokeWidth={1.75} />
          </span>
          <h3 className="font-body text-base font-bold text-ink">Entrenamientos y partidos de hoy</h3>
        </div>
        <StatusBadge label={`${entradas.length} ${entradas.length === 1 ? 'evento' : 'eventos'}`} tono="exito" />
      </div>

      {entradas.length === 0 ? (
        <EmptyState
          compacta
          icono={<CalendarDays size={32} className="text-club" />}
          titulo="Sin actividad hoy"
          descripcion="No hay entrenamientos ni partidos programados para hoy."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {entradas.map((entrada) => {
            const tarjeta = (
              <TrainingCard
                disposicion="agenda"
                horaInicio={entrada.horaInicio}
                horaRango={`${entrada.horaInicio}–${entrada.horaFin}`}
                equipoNombre={entrada.equipoNombre}
                tipoEtiqueta={entrada.tipoEtiqueta}
                colorFondo=""
                colorBorde={entrada.colorBorde}
                pabellonNombre={entrada.pabellonNombre}
                canchaNombre={entrada.canchaNombre}
                entrenadorEtiqueta={entrada.entrenadorEtiqueta}
                esPuntual={entrada.esPuntual}
                cancelada={entrada.cancelada}
                motivoCancelacion={entrada.motivoCancelacion}
                estadoBadge={entrada.estadoBadge}
                contenidoExtra={entrada.contenidoExtra}
                acciones={entrada.acciones}
              />
            )

            if (!entrada.href || entrada.cancelada) {
              return <div key={entrada.id}>{tarjeta}</div>
            }

            return (
              <a key={entrada.id} href={entrada.href} className="block">
                {tarjeta}
              </a>
            )
          })}
        </div>
      )}

      {pie && <div className="mt-4 flex flex-col items-center gap-2">{pie}</div>}
    </div>
  )
}
