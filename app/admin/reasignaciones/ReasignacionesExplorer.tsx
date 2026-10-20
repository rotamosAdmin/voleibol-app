'use client'

import { ArrowRight } from 'lucide-react'
import RankingBar from '@/components/ui/RankingBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import { formatoFecha } from '@/lib/formatoFecha'
import FiltrosReasignaciones from './FiltrosReasignaciones'
import { useZonaClub } from '@/components/ProveedorZonaClub'

export type Entrenador = { id: string; nombre: string }
export type FilaHistorial = {
  id: string
  fecha_hora: string
  equipo_nombre: string | null
  /** Feature #587: reasignación de un partido (no de un entrenamiento). */
  es_partido: boolean
  anterior_id: string | null
  anterior_nombre: string | null
  nuevo_nombre: string | null
  reasignado_por_nombre: string | null
}

type ReasignacionesExplorerProps = {
  desde: string
  hasta: string
  entrenadorFiltro: string
  entrenadores: Entrenador[]
  historial: FilaHistorial[]
  error: string | null
}

/**
 * Render y filtros de `/admin/reasignaciones` — techdebt #408, mismo motivo
 * que `EstadisticasExplorer`: `DataTable` recibe funciones `render`, que no
 * pueden cruzar el límite Server → Client.
 */
export default function ReasignacionesExplorer({
  desde,
  hasta,
  entrenadorFiltro,
  entrenadores,
  historial,
  error,
}: ReasignacionesExplorerProps) {
  const zona = useZonaClub()
  // Ranking: quién cede entrenamientos o partidos con más frecuencia (aparece como
  // "anterior", es decir, se lo han quitado a él/ella)
  const conteoPorEntrenador = new Map<string, { nombre: string; total: number }>()
  for (const fila of historial) {
    if (!fila.anterior_id) continue
    const actual = conteoPorEntrenador.get(fila.anterior_id) ?? { nombre: fila.anterior_nombre ?? '—', total: 0 }
    actual.total += 1
    conteoPorEntrenador.set(fila.anterior_id, actual)
  }
  const ranking = [...conteoPorEntrenador.values()].sort((a, b) => b.total - a.total)
  const maxRanking = ranking[0]?.total ?? 1

  const columnasHistorial: DataTableColumna<FilaHistorial>[] = [
    { id: 'fecha', etiqueta: 'Fecha', ordenable: true, valorOrden: (f) => f.fecha_hora, render: (f) => formatoFecha(f.fecha_hora, zona) },
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (f) => f.equipo_nombre ?? '', render: (f) => f.equipo_nombre ?? '—' },
    {
      id: 'tipo',
      etiqueta: 'Tipo',
      ordenable: true,
      valorOrden: (f) => (f.es_partido ? 'Partido' : 'Entrenamiento'),
      render: (f) => (f.es_partido ? 'Partido' : 'Entrenamiento'),
    },
    {
      id: 'cambio',
      etiqueta: 'Cambio',
      render: (f) => (
        <span className="text-text-secondary">
          {f.anterior_nombre ?? 'Sin entrenador previo'} → <span className="font-medium text-ink">{f.nuevo_nombre ?? '—'}</span>
        </span>
      ),
    },
    { id: 'reasignado_por', etiqueta: 'Reasignado por', render: (f) => f.reasignado_por_nombre ?? '—' },
  ]

  return (
    <>
      <div className="mt-6">
        <FiltrosReasignaciones desde={desde} hasta={hasta} entrenador={entrenadorFiltro} entrenadores={entrenadores} />
      </div>

      {error && <p className="text-sm text-danger mb-4">No se ha podido cargar el histórico: {error}</p>}

      <p className="text-sm font-medium mb-2">Quién cede entrenamientos o partidos con más frecuencia</p>
      <div className="mb-8">
        {ranking.length === 0 ? (
          <EmptyState
            compacta
            icono={<ArrowRight size={32} className="text-club" />}
            titulo="Sin reasignaciones"
            descripcion="No ha habido reasignaciones en este periodo."
          />
        ) : (
          <div className="bg-surface border border-line rounded-lg p-4 flex flex-col gap-3">
            {ranking.map((r) => (
              <RankingBar key={r.nombre} etiqueta={r.nombre} valor={r.total} max={maxRanking} tono="advertencia" />
            ))}
          </div>
        )}
      </div>

      <p className="text-sm font-medium mb-2">Historial completo</p>
      <DataTable
        columnas={columnasHistorial}
        filas={historial}
        claveFila={(f) => f.id}
        estadoVacio={<p className="text-sm font-body text-text-secondary">No hay reasignaciones con estos filtros.</p>}
      />
    </>
  )
}
