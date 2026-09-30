'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, ChevronUp, CircleCheck, CircleX, Clock, Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { AsistenciaEventoHoy, ResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import type { AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import type { EstadoAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'

type AsistenciaEquipoEntrenadorProps = {
  /** `obtenerResumenAsistenciaEntrenador` de todos los equipos del entrenador — el filtro se aplica aquí. */
  resumen: ResumenAsistenciaEntrenador
  /** Los mismos que `MisEquiposEntrenador`: opciones del selector y tipo de liga del punto de color. */
  equipos: EquipoConDetalleEntrenador[]
  /** Filtro compartido del Dashboard (Mis equipos ↔ Asistencia ↔ Clasificación); `null` = "Todos los equipos". */
  equipoSeleccionadoId: string | null
  onSeleccionar: (equipoId: string | null) => void
  /** Server Action `cargarAsistenciaEventoEntrenador` (app/entrenador/actions.ts); `null` si el evento no es de sus equipos. */
  onCargarAsistenciaEvento: (eventoId: string) => Promise<AsistenciaJugadora[] | null>
}

type Totales = { confirmadas: number; noAsisten: number; pendientes: number }

const TODOS = ''

function totalesDe(eventos: AsistenciaEventoHoy[]): Totales {
  return eventos.reduce(
    (t, e) => ({ confirmadas: t.confirmadas + e.confirmados, noAsisten: t.noAsisten + e.noAsisten, pendientes: t.pendientes + e.pendientes }),
    { confirmadas: 0, noAsisten: 0, pendientes: 0 }
  )
}

function horaDe(fechaHora: string): string {
  return new Date(fechaHora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
}

function tipoDe(tipo: string): string {
  return tipo === 'partido' ? 'Partido' : 'Entrenamiento'
}

/**
 * Bloque "Asistencia del equipo" del nuevo dashboard de Entrenador (issue
 * #530, mockups public/components/asistencia.png y detalleAsistencia.png).
 * Entrega aislada, igual que `MisEquiposEntrenador`: la monta la issue #525,
 * que guarda el filtro de equipo compartido.
 *
 * El selector del bloque (y el del detalle) es ese mismo filtro compartido
 * (decisión explícita del usuario): cambiarlo aquí selecciona también la
 * tarjeta de Mis equipos, y viceversa. El filtrado y el agregado de "Todos
 * los equipos" se calculan aquí sobre `resumen.eventos`, así que cambiar el
 * filtro actualiza el bloque al instante, sin volver a pedir datos.
 *
 * Pulsar una sesión abre el detalle con esa sesión desplegada; cada sesión
 * carga su lista de jugadoras bajo demanda (`onCargarAsistenciaEvento`) la
 * primera vez que se despliega en ese detalle. Ver docs/DESIGN.md §"AsistenciaEquipoEntrenador".
 */
export default function AsistenciaEquipoEntrenador({
  resumen,
  equipos,
  equipoSeleccionadoId,
  onSeleccionar,
  onCargarAsistenciaEvento,
}: AsistenciaEquipoEntrenadorProps) {
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const [desplegadoId, setDesplegadoId] = useState<string | null>(null)
  // Listas ya cargadas en este detalle; se vacían al cerrarlo para no enseñar respuestas viejas al reabrirlo.
  const [cargas, setCargas] = useState<Record<string, CargaAsistencia>>({})

  const eventos = equipoSeleccionadoId === null ? resumen.eventos : resumen.eventos.filter((e) => e.equipoId === equipoSeleccionadoId)
  const totales = totalesDe(eventos)
  const tipoLigaPorEquipo = new Map(equipos.map((e) => [e.id, e.tipoLiga]))

  async function cargar(eventoId: string) {
    setCargas((c) => ({ ...c, [eventoId]: { estado: 'cargando' } }))
    let jugadoras: AsistenciaJugadora[] | null = null
    try {
      jugadoras = await onCargarAsistenciaEvento(eventoId)
    } catch {
      jugadoras = null
    }
    setCargas((c) => ({ ...c, [eventoId]: jugadoras ? { estado: 'lista', jugadoras } : { estado: 'error' } }))
  }

  function alternar(eventoId: string) {
    if (desplegadoId === eventoId) {
      setDesplegadoId(null)
      return
    }
    setDesplegadoId(eventoId)
    if (!cargas[eventoId] || cargas[eventoId].estado === 'error') void cargar(eventoId)
  }

  /** Pulsar una sesión de la tarjeta abre el detalle con esa sesión ya desplegada. */
  function abrirDetalle(eventoId: string) {
    setDetalleAbierto(true)
    setDesplegadoId(eventoId)
    void cargar(eventoId)
  }

  function cerrarDetalle() {
    setDetalleAbierto(false)
    setDesplegadoId(null)
    setCargas({})
  }

  const selector = (id: string) =>
    equipos.length > 1 && (
      <SelectorEquipo id={id} equipos={equipos} equipoSeleccionadoId={equipoSeleccionadoId} onSeleccionar={onSeleccionar} />
    )

  return (
    // min-w-0: como elemento de un grid (dashboard, #525), sin esto la columna crece hasta el ancho del texto sin truncar de las filas y desborda en móvil.
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <Users size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Asistencia del equipo</h3>
        </div>
        {selector('asistencia-equipo-filtro')}
      </div>

      {equipos.length === 0 ? (
        <EmptyState
          compacta
          icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
          titulo="Sin equipos asignados"
          descripcion="Todavía no eres entrenador/a principal ni secundario/a de ningún equipo."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <FilaTotales totales={totales} />
          {eventos.length === 0 ? (
            <EmptyState
              compacta
              icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
              titulo="Sin sesiones hoy"
              descripcion="No hay entrenamientos ni partidos hoy para este filtro."
            />
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {eventos.map((evento) => (
                <li key={evento.eventoId}>
                  <button
                    type="button"
                    onClick={() => abrirDetalle(evento.eventoId)}
                    aria-label={`Ver asistencia de ${evento.equipoNombre} a las ${horaDe(evento.fechaHora)}`}
                    className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-marfil"
                  >
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${coloresTipoLiga(tipoLigaPorEquipo.get(evento.equipoId) ?? null).solido}`}
                      aria-hidden="true"
                    />
                    <span className="shrink-0 font-body text-sm tabular-nums text-ink">{horaDe(evento.fechaHora)}</span>
                    <span className="min-w-0 flex-1 truncate font-body text-sm text-ink">
                      {evento.equipoNombre}
                      <span className="text-text-secondary"> · {tipoDe(evento.tipo)}</span>
                    </span>
                    <span className="shrink-0 font-body text-sm tabular-nums text-text-secondary">
                      {evento.confirmados}/{evento.totalRoster}
                    </span>
                    <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {detalleAbierto && (
        <Modal titulo="Asistencia del equipo" onCerrar={cerrarDetalle} ancho="md">
          <DetalleAsistencia
            eventos={eventos}
            totales={totales}
            selector={selector('asistencia-equipo-filtro-detalle')}
            desplegadoId={desplegadoId}
            cargas={cargas}
            onAlternar={alternar}
          />
        </Modal>
      )}
    </div>
  )
}

function SelectorEquipo({
  id,
  equipos,
  equipoSeleccionadoId,
  onSeleccionar,
}: {
  id: string
  equipos: EquipoConDetalleEntrenador[]
  equipoSeleccionadoId: string | null
  onSeleccionar: (equipoId: string | null) => void
}) {
  return (
    <select
      id={id}
      aria-label="Filtrar por equipo"
      value={equipoSeleccionadoId ?? TODOS}
      onChange={(e) => onSeleccionar(e.target.value === TODOS ? null : e.target.value)}
      className="h-10 min-w-0 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
    >
      <option value={TODOS}>Todos los equipos</option>
      {equipos.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  )
}

/**
 * Tono de cada estado — mismo reparto que `StatusBadge` (éxito/error/
 * advertencia). El amarillo de competición no tiene contraste suficiente
 * como texto sobre fondo claro, así que en "Pendiente" solo el icono lleva
 * el color y el texto va en `text-ink` (mismo criterio que el tono
 * `advertencia` de `StatusBadge`).
 */
const ESTADOS: Record<EstadoAsistenciaDeportista, { etiqueta: string; recuadro: string; texto: string; icono: string; Icono: typeof CircleCheck }> = {
  confirmado: { etiqueta: 'Confirmada', recuadro: 'border-success/30 bg-success/5', texto: 'text-success', icono: 'text-success', Icono: CircleCheck },
  rechazado: { etiqueta: 'No asiste', recuadro: 'border-danger/30 bg-danger/5', texto: 'text-danger', icono: 'text-danger', Icono: CircleX },
  pendiente: { etiqueta: 'Pendiente', recuadro: 'border-competicion/50 bg-competicion/10', texto: 'text-ink', icono: 'text-competicion', Icono: Clock },
}

/** Los tres recuadros del mockup; el detalle los muestra con icono (`conIconos`), la tarjeta solo con cifra. */
function FilaTotales({ totales, conIconos = false }: { totales: Totales; conIconos?: boolean }) {
  const recuadros: { estado: EstadoAsistenciaDeportista; valor: number; titulo: string }[] = [
    { estado: 'confirmado', valor: totales.confirmadas, titulo: 'Confirmadas' },
    { estado: 'rechazado', valor: totales.noAsisten, titulo: 'No asisten' },
    { estado: 'pendiente', valor: totales.pendientes, titulo: 'Pendientes' },
  ]
  return (
    <div className="grid grid-cols-3 gap-2">
      {recuadros.map(({ estado, valor, titulo }) => {
        const tono = ESTADOS[estado]
        return (
          <div key={estado} className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-center ${tono.recuadro}`}>
            {conIconos && <tono.Icono size={20} strokeWidth={1.75} className={tono.icono} aria-hidden="true" />}
            <span className={`font-display text-2xl font-bold tabular-nums ${tono.texto}`}>{valor}</span>
            <span className={`font-body text-xs ${tono.texto}`}>{titulo}</span>
          </div>
        )
      })}
    </div>
  )
}

type CargaAsistencia = { estado: 'cargando' } | { estado: 'error' } | { estado: 'lista'; jugadoras: AsistenciaJugadora[] }

/** Contenido del `Modal` (mockup detalleAsistencia.png): selector, recuadros con icono y "Sesiones de hoy" plegable, con cada sesión en acordeón. */
function DetalleAsistencia({
  eventos,
  totales,
  selector,
  desplegadoId,
  cargas,
  onAlternar,
}: {
  eventos: AsistenciaEventoHoy[]
  totales: Totales
  selector: ReactNode
  desplegadoId: string | null
  cargas: Record<string, CargaAsistencia>
  onAlternar: (eventoId: string) => void
}) {
  const [sesionesAbiertas, setSesionesAbiertas] = useState(true)

  return (
    <div className="flex flex-col gap-4">
      {selector}
      <FilaTotales totales={totales} conIconos />

      <div>
        <button
          type="button"
          onClick={() => setSesionesAbiertas((a) => !a)}
          aria-expanded={sesionesAbiertas}
          className="flex min-h-11 w-full items-center justify-between font-body text-base font-bold text-ink"
        >
          Sesiones de hoy
          {sesionesAbiertas ? (
            <ChevronUp size={18} strokeWidth={1.75} className="text-text-secondary" aria-hidden="true" />
          ) : (
            <ChevronDown size={18} strokeWidth={1.75} className="text-text-secondary" aria-hidden="true" />
          )}
        </button>

        {sesionesAbiertas &&
          (eventos.length === 0 ? (
            <EmptyState
              compacta
              icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
              titulo="Sin sesiones hoy"
              descripcion="No hay entrenamientos ni partidos hoy para este filtro."
            />
          ) : (
            <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
              {eventos.map((evento) => {
                const desplegado = desplegadoId === evento.eventoId
                return (
                  <li key={evento.eventoId} className="rounded-lg border border-line">
                    <button
                      type="button"
                      onClick={() => onAlternar(evento.eventoId)}
                      aria-expanded={desplegado}
                      className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left"
                    >
                      <span className="shrink-0 font-body text-sm font-bold tabular-nums text-ink">{horaDe(evento.fechaHora)}</span>
                      <span className="min-w-0 flex-1 truncate font-body text-sm font-bold text-ink">
                        {evento.equipoNombre}
                        <span className="font-normal text-text-secondary"> · {tipoDe(evento.tipo)}</span>
                      </span>
                      <span className="shrink-0 font-body text-sm tabular-nums text-text-secondary">
                        {evento.confirmados}/{evento.totalRoster}
                      </span>
                      <ChevronRight
                        size={18}
                        strokeWidth={1.75}
                        className={`shrink-0 text-text-secondary transition-transform ${desplegado ? 'rotate-90' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {desplegado && <ListaJugadoras carga={cargas[evento.eventoId]} />}
                  </li>
                )
              })}
            </ul>
          ))}
      </div>
    </div>
  )
}

function ListaJugadoras({ carga }: { carga: CargaAsistencia | undefined }) {
  if (!carga || carga.estado === 'cargando') {
    return <p className="border-t border-line px-3 py-3 font-body text-sm text-text-secondary">Cargando…</p>
  }
  if (carga.estado === 'error') {
    return <p className="border-t border-line px-3 py-3 font-body text-sm text-danger">No se pudo cargar la asistencia.</p>
  }
  if (carga.jugadoras.length === 0) {
    return <p className="border-t border-line px-3 py-3 font-body text-sm text-text-secondary">Este equipo no tiene jugadoras en alta.</p>
  }
  return (
    <ul className="divide-y divide-line border-t border-line">
      {carga.jugadoras.map((j) => {
        const tono = ESTADOS[j.estado]
        return (
          <li key={j.personaId} className="flex items-start gap-3 px-3 py-2">
            <tono.Icono size={18} strokeWidth={1.75} className={`mt-0.5 shrink-0 ${tono.icono}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-body text-sm text-ink">{j.nombre}</span>
            <span className="flex shrink-0 flex-col items-end">
              <span className={`font-body text-sm ${tono.texto}`}>{tono.etiqueta}</span>
              {j.estado === 'rechazado' && j.motivo && (
                <span className="font-body text-xs text-text-secondary">Motivo: {j.motivo}</span>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
