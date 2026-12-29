'use client'

import { ReactNode, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import TrainingCard from '@/components/ui/TrainingCard'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import RecogidaMarcador from '@/components/partidos/RecogidaMarcador'
import MarcadorPartido from '@/components/deportista/MarcadorPartido'
import { partidoJugado } from '@/lib/partidos/resultadoProvisional'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import type { ConvocatoriaPartido, DeportistaOtroEquipo, ResultadoGuardarConvocatoria } from '@/lib/entrenador/convocatoriaPartido'
import ConvocatoriaPartidoEntrenador from './ConvocatoriaPartidoEntrenador'
import AccionesPartidoEntrenador from './AccionesPartidoEntrenador'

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
  /**
   * Feature #599: partido visitante — en vez de navegar a `href`, la fila
   * ofrece "Ver" y abre el detalle de partido de Deportista; si está
   * finalizado, la línea del lugar pasa a ser el marcador.
   */
  partidoVisitante?: PartidoCalendarioDeportista
  /** Feature #599: el detalle de `partidoVisitante` lleva la convocatoria (solo si entrena a su equipo, como en "Próximos partidos"). */
  conConvocatoria?: boolean
  /**
   * Feature #599: asignado/real del partido visitante, para las acciones
   * Reasignar/Aplazamiento/Incidencia de su detalle (`AccionesPartidoEntrenador`,
   * las mismas que `/entrenador/partido/[id]`). Solo si no está finalizado.
   */
  reasignacion?: { entrenadorAsignadoId: string | null; entrenadorRealId: string | null }
}

type BloqueHoyEntrenadorProps = {
  entradas: EntradaHoyEntrenador[]
  /**
   * Enlaces bajo la lista (issue #525): "Ver todo lo de hoy (incluidos los
   * finalizados)" y "como segundo entrenador" — misma lógica (`?todas=1`,
   * `?segundo=1`) que ya tenía Inicio del Entrenador antes del rediseño.
   */
  pie?: ReactNode
  /** Feature #599: Server Actions de la convocatoria (app/entrenador/actions.ts), para el detalle de un partido visitante. */
  onCargarConvocatoria?: (partidoId: string) => Promise<ConvocatoriaPartido | null>
  onGuardarConvocatoria?: (partidoId: string, personaIds: string[]) => Promise<ResultadoGuardarConvocatoria>
  /** Feature #630: `onBuscarOtrosEquipos` de `ConvocatoriaPartidoEntrenador`. */
  onBuscarOtrosEquiposConvocatoria?: (partidoId: string) => Promise<DeportistaOtroEquipo[] | null>
  /** Feature #599: `entrenadores_activos()`, para reasignar un partido visitante desde su detalle. */
  entrenadores?: { id: string; nombre: string }[]
}

/**
 * Bloque "Entrenamientos y partidos de hoy" del nuevo dashboard de
 * Entrenador — componente contractual, ver docs/DESIGN.md §7
 * "BloqueHoyEntrenador", mockup `docs/mockups/components/staffHoy.png` y
 * `docs/mockups/Staff/VentanaEntrenador_Desktop.png` (issue #526).
 *
 * Montado en `app/entrenador/page.tsx` por la issue #525 (antes, entrega
 * aislada en /design-system). El título grande "Hoy" y la fecha
 * (PageHeader) son de la página y no viven aquí.
 *
 * Feature #599: un partido visitante no cancelado no navega a
 * `/entrenador/partido/[id]` (sus balones no aplican fuera de casa): su
 * botón dice "Ver" y abre el detalle de partido de Deportista tal cual —
 * `DetallePartidoJugadoModal` si está finalizado o tiene resultado provisional
 * del marcador en directo (#1110) (como "Últimos
 * resultados", con el marcador también en la fila) y
 * `DetalleProximoPartidoModal` sin "¿Asistirás?" y con la convocatoria en
 * cualquier otro estado (como "Próximos partidos"). Mismo criterio de
 * estado que "Hoy en el club" de Admin (issue #615). Sin finalizar, el
 * detalle lleva además las acciones de `/entrenador/partido/[id]`
 * (Reasignar, Aplazamiento, Incidencia — `AccionesPartidoEntrenador`).
 */
export default function BloqueHoyEntrenador({
  entradas,
  pie,
  onCargarConvocatoria,
  onGuardarConvocatoria,
  onBuscarOtrosEquiposConvocatoria,
  entrenadores = [],
}: BloqueHoyEntrenadorProps) {
  const router = useRouter()

  // refresh-cliente: reasignar puede quitar el acceso al partido; la recarga decide qué sigue viéndose
  function recargarTrasReasignar() {
    router.refresh()
  }
  // Por id, no la entrada en sí: tras reasignar o pedir el aplazamiento se
  // refresca la página y el detalle abierto debe reflejar los datos nuevos
  // (o cerrarse si la fila desaparece, p. ej. al ceder el partido a otro).
  const [abiertaId, setAbiertaId] = useState<string | null>(null)
  const abierta = entradas.find((e) => e.id === abiertaId) ?? null
  const partidoAbierto = abierta?.partidoVisitante

  return (
    <>
      <RecogidaMarcador partidos={entradas.flatMap((e) => e.partidoVisitante ?? [])} />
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
                  textoAccion={entrada.partidoVisitante ? 'Ver' : undefined}
                  sustitutoLugar={
                    entrada.partidoVisitante && partidoJugado(entrada.partidoVisitante) ? <MarcadorPartido partido={entrada.partidoVisitante} /> : undefined
                  }
                />
              )

              if (entrada.cancelada) {
                return <div key={entrada.id}>{tarjeta}</div>
              }

              if (entrada.partidoVisitante) {
                return (
                  <button key={entrada.id} type="button" onClick={() => setAbiertaId(entrada.id)} className="block w-full text-left">
                    {tarjeta}
                  </button>
                )
              }

              if (!entrada.href) {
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

      {partidoAbierto &&
        (partidoJugado(partidoAbierto) ? (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setAbiertaId(null)} />
        ) : (
          <DetalleProximoPartidoModal
            partido={partidoAbierto}
            onCerrar={() => setAbiertaId(null)}
            sinAsistencia
            pie={
              <>
                {abierta?.conConvocatoria && onCargarConvocatoria && onGuardarConvocatoria && (
                  <ConvocatoriaPartidoEntrenador
                    key={partidoAbierto.id}
                    partidoId={partidoAbierto.id}
                    onCargar={onCargarConvocatoria}
                    onGuardar={onGuardarConvocatoria}
                    onBuscarOtrosEquipos={onBuscarOtrosEquiposConvocatoria}
                  />
                )}
                {abierta?.reasignacion && (
                  <>
                    <hr className="my-4 border-line" />
                    <AccionesPartidoEntrenador
                      key={partidoAbierto.id}
                      partidoId={partidoAbierto.id}
                      estado={partidoAbierto.estado}
                      entrenadorAsignadoId={abierta.reasignacion.entrenadorAsignadoId}
                      entrenadorRealId={abierta.reasignacion.entrenadorRealId}
                      entrenadores={entrenadores}
                      onReasignado={recargarTrasReasignar}
                    />
                  </>
                )}
              </>
            }
          />
        ))}
    </>
  )
}
