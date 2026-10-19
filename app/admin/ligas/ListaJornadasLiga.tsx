'use client'

import { Trash2, Whistle } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import StatusBadge from '@/components/ui/StatusBadge'
import { arbitrosDelPartido } from '@/lib/ligas/arbitrosLiga'
import type { AsignacionEdicion } from '@/lib/ligas/arbitrosLigaDb'
import { ETIQUETA_ESTADO_PARTIDO_LIGA, TONO_ESTADO_PARTIDO_LIGA } from '@/lib/ligas/resultadoPartidoLiga'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import type { JornadaVista, PartidoJornadaVista } from '@/lib/ligas/jornadasLigaDb'

const FORMATO_FECHA = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

function fechaLarga(fechaISO: string): string {
  return FORMATO_FECHA.format(new Date(`${fechaISO}T00:00:00Z`))
}

/**
 * Jornadas de una edición (feature #830): una caja por jornada, con su título
 * en Oswald y sus datos, y una `DataTable` de sus partidos. Misma composición
 * que las ediciones de cada liga en `LigasExplorer`. Desde la #875 muestra los
 * árbitros de cada jornada y partido, con `Whistle` para asignarlos.
 */
export default function ListaJornadasLiga({
  jornadas,
  partidosLiga,
  soloConsulta,
  onResultado,
  onEliminar,
  onEliminarPartido,
  asignaciones,
  onArbitrosJornada,
  onArbitrosPartido,
}: {
  jornadas: JornadaVista[]
  partidosLiga: PartidoLigaVista[]
  soloConsulta: boolean
  /** Abre el resultado del partido (feature #831). */
  onResultado: (partidoId: string) => void
  onEliminar: (jornada: JornadaVista) => void
  /** Borra un partido pendiente (feature #851). */
  onEliminarPartido: (partido: PartidoJornadaVista) => void
  /** Árbitros de la edición, con su nivel (feature #875). */
  asignaciones: AsignacionEdicion[]
  onArbitrosJornada: (jornada: JornadaVista) => void
  onArbitrosPartido: (partido: PartidoJornadaVista, jornada: JornadaVista) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      {jornadas.map((jornada) => {
        const columnas: DataTableColumna<PartidoJornadaVista>[] = [
          { id: 'hora', etiqueta: 'Hora', render: (p) => <span className="font-medium text-ink">{p.hora}</span> },
          { id: 'cancha', etiqueta: 'Cancha', render: (p) => <span className="text-text-secondary">{jornada.canchas[p.cancha - 1] ?? `Cancha ${p.cancha}`}</span> },
          { id: 'local', etiqueta: 'Local', render: (p) => <span className="text-ink">{p.localNombre}</span> },
          { id: 'visitante', etiqueta: 'Visitante', render: (p) => <span className="text-ink">{p.visitanteNombre}</span> },
          {
            id: 'arbitros',
            etiqueta: 'Árbitros',
            render: (p) => {
              const nombres = arbitrosDelPartido(asignaciones, { id: p.id, jornadaId: jornada.id }).map((a) => a.nombre)
              return (
                <span className="flex items-center gap-2">
                  <span className="text-text-secondary">{nombres.join(', ') || '—'}</span>
                  {!soloConsulta && (
                    <button
                      type="button"
                      onClick={() => onArbitrosPartido(p, jornada)}
                      className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
                      aria-label={`Árbitros del partido ${p.localNombre} - ${p.visitanteNombre}`}
                      title="Árbitros del partido"
                    >
                      <Whistle size={16} />
                    </button>
                  )}
                </span>
              )
            },
          },
          {
            id: 'estado',
            etiqueta: 'Estado',
            render: (p) => <StatusBadge label={ETIQUETA_ESTADO_PARTIDO_LIGA[p.estado]} tono={TONO_ESTADO_PARTIDO_LIGA[p.estado]} />,
          },
          {
            id: 'resultado',
            etiqueta: 'Resultado',
            render: (p) => {
              const vista = partidosLiga.find((x) => x.id === p.id)
              const marcador = vista && vista.setsLocal !== null && vista.setsVisitante !== null ? `${vista.setsLocal} - ${vista.setsVisitante}` : null
              return (
                <span className="flex items-center gap-3">
                  {marcador && <span className="font-display font-bold text-ink">{marcador}</span>}
                  {vista && (
                    <button type="button" onClick={() => onResultado(p.id)} className="font-body text-sm font-medium text-club hover:underline">
                      {soloConsulta ? 'Ver' : 'Resultado'}
                    </button>
                  )}
                  {!soloConsulta && p.estado === 'pendiente' && (
                    <button
                      type="button"
                      onClick={() => onEliminarPartido(p)}
                      className="rounded-lg p-1.5 text-danger hover:bg-marfil"
                      aria-label={`Borrar el partido ${p.localNombre} - ${p.visitanteNombre}`}
                      title="Borrar partido"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </span>
              )
            },
          },
        ]
        return (
          <section key={jornada.id} aria-label={`Jornada ${jornada.numero}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
            <header className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Jornada {jornada.numero}</h2>
                <p className="font-body text-sm capitalize text-text-secondary">{fechaLarga(jornada.fecha)}</p>
                <p className="font-body text-sm text-text-secondary">
                  {jornada.pabellonNombre} · {jornada.horaInicio} · {jornada.duracionMin} min · {jornada.partidosPorEquipo} partidos por equipo
                </p>
                <p className="flex items-center gap-1.5 font-body text-sm text-text-secondary">
                  <Whistle size={16} className="shrink-0" aria-hidden="true" />
                  {asignaciones
                    .filter((a) => a.nivel === 'jornada' && a.jornadaId === jornada.id)
                    .map((a) => a.nombre)
                    .join(', ') || 'Sin árbitros propios de la jornada'}
                  {!soloConsulta && (
                    <button type="button" onClick={() => onArbitrosJornada(jornada)} className="ml-1 font-medium text-club hover:underline">
                      Árbitros
                    </button>
                  )}
                </p>
              </div>
              {!soloConsulta && (
                <button
                  type="button"
                  onClick={() => onEliminar(jornada)}
                  className="rounded-lg p-1.5 text-danger hover:bg-marfil"
                  aria-label={`Eliminar la jornada ${jornada.numero}`}
                  title="Eliminar jornada"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </header>
            <DataTable columnas={columnas} filas={jornada.partidos} claveFila={(p) => p.id} estadoVacio={null} />
          </section>
        )
      })}
    </div>
  )
}
