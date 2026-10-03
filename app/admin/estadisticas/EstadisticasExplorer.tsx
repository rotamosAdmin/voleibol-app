'use client'

import { ClipboardCheck, CalendarX, TriangleAlert, ArrowRight } from 'lucide-react'
import KpiCard from '@/components/ui/KpiCard'
import StatusBadge from '@/components/ui/StatusBadge'
import RankingBar from '@/components/ui/RankingBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import FiltrosEstadisticas from './FiltrosEstadisticas'

export type FilaEstadistica = {
  entrenador_id: string
  nombre: string
  sesiones_esperadas: number
  sesiones_registradas: number
  balones_perdidos: number
  reasignaciones: number
}

type EstadisticasExplorerProps = {
  desde: string
  hasta: string
  tipoLiga: string
  error: string | null
  datos: FilaEstadistica[]
  incidenciasAbiertas: number
  sesionesConTipo: { balones_perdidos: number; tipo_liga: string | null }[]
  partidosConTipo: { balones_no_devueltos: number; tipo_liga: string | null }[]
}

function sumarPorTipoLiga<K extends string>(lista: ({ tipo_liga: string | null } & Record<K, number>)[], campo: K) {
  const resultado = { federado: 0, ads: 0 }
  for (const fila of lista) {
    if (fila.tipo_liga === 'federado') resultado.federado += fila[campo] ?? 0
    if (fila.tipo_liga === 'ads') resultado.ads += fila[campo] ?? 0
  }
  return resultado
}

/**
 * Render y filtros de `/admin/estadisticas` — techdebt #408. `page.tsx`
 * (Server Component) solo consulta la BD; los cálculos derivados y el
 * `DataTable` viven aquí porque sus columnas pasan funciones `render`, que
 * no pueden cruzar el límite Server → Client (mismo motivo que
 * `PersonasExplorer`/`PartidosDeTemporada`).
 */
export default function EstadisticasExplorer({
  desde,
  hasta,
  tipoLiga,
  error,
  datos,
  incidenciasAbiertas,
  sesionesConTipo,
  partidosConTipo,
}: EstadisticasExplorerProps) {
  const totalBalonesEntrenos = datos.reduce((acc, f) => acc + f.balones_perdidos, 0)
  const totalBalonesPartidos = partidosConTipo.reduce((acc, p) => acc + (p.balones_no_devueltos ?? 0), 0)
  const totalEsperadas = datos.reduce((acc, f) => acc + f.sesiones_esperadas, 0)
  const totalRegistradas = datos.reduce((acc, f) => acc + f.sesiones_registradas, 0)
  const totalSinRegistrar = Math.max(0, totalEsperadas - totalRegistradas)
  const cumplimiento = totalEsperadas > 0 ? Math.round((totalRegistradas / totalEsperadas) * 100) : null

  const perdidosPorLiga = sumarPorTipoLiga(sesionesConTipo, 'balones_perdidos')
  const noDevueltosPorLiga = sumarPorTipoLiga(partidosConTipo, 'balones_no_devueltos')

  const rankingPerdidos = [...datos].filter((f) => f.balones_perdidos > 0).sort((a, b) => b.balones_perdidos - a.balones_perdidos)
  const maxPerdidos = rankingPerdidos[0]?.balones_perdidos ?? 1

  const rankingCumplimiento = [...datos]
    .filter((f) => f.sesiones_esperadas > 0)
    .map((f) => ({ ...f, porcentaje: Math.round((f.sesiones_registradas / f.sesiones_esperadas) * 100) }))
    .sort((a, b) => a.porcentaje - b.porcentaje)
    .filter((f) => f.porcentaje < 100)

  const rankingReasignaciones = [...datos].filter((f) => f.reasignaciones > 0).sort((a, b) => b.reasignaciones - a.reasignaciones)
  const maxReasignaciones = rankingReasignaciones[0]?.reasignaciones ?? 1

  const columnasCumplimiento: DataTableColumna<(typeof rankingCumplimiento)[number]>[] = [
    { id: 'nombre', etiqueta: 'Entrenador', ordenable: true, valorOrden: (f) => f.nombre, render: (f) => f.nombre },
    {
      id: 'registro',
      etiqueta: 'Registro',
      ordenable: true,
      valorOrden: (f) => f.porcentaje,
      render: (f) => (
        <span className="text-danger">
          {f.sesiones_registradas}/{f.sesiones_esperadas} sesiones ({f.porcentaje}%)
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="mt-6">
        <FiltrosEstadisticas desde={desde} hasta={hasta} tipoLiga={tipoLiga} />
      </div>

      {error && <p className="text-sm text-danger mb-4">No se han podido cargar las estadísticas: {error}</p>}

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 mb-8">
        <KpiCard
          icono={<VolleyballIcon size={20} />}
          titulo="Balones perdidos"
          valor={totalBalonesEntrenos + totalBalonesPartidos}
          subtitulo={`${totalBalonesEntrenos} entrenos · ${totalBalonesPartidos} partidos`}
        />
        <KpiCard
          icono={<ClipboardCheck size={20} />}
          titulo="Cumplimiento de registro"
          valor={cumplimiento !== null ? `${cumplimiento}%` : '—'}
        />
        <KpiCard icono={<CalendarX size={20} />} titulo="Sesiones sin registrar" valor={totalSinRegistrar} />
        <KpiCard
          icono={<TriangleAlert size={20} />}
          titulo="Incidencias abiertas"
          valor={incidenciasAbiertas}
          estado={incidenciasAbiertas > 0 ? 'error' : 'normal'}
        />
      </div>

      {/* Comparativa Federado vs ADS */}
      <p className="text-sm font-medium mb-2">Federado vs ADS</p>
      <div className="grid grid-cols-2 gap-3 mb-8">
        <div className="bg-surface border border-line rounded-lg p-4">
          <div className="mb-2">
            <StatusBadge label="Federado" tono="info" />
          </div>
          <p className="text-sm text-text-secondary">
            Balones perdidos (entrenos): <span className="font-medium text-ink">{perdidosPorLiga.federado}</span>
          </p>
          <p className="text-sm text-text-secondary">
            No devueltos (partidos): <span className="font-medium text-ink">{noDevueltosPorLiga.federado}</span>
          </p>
        </div>
        <div className="bg-surface border border-line rounded-lg p-4">
          <div className="mb-2">
            <StatusBadge label="ADS" tono="advertencia" />
          </div>
          <p className="text-sm text-text-secondary">
            Balones perdidos (entrenos): <span className="font-medium text-ink">{perdidosPorLiga.ads}</span>
          </p>
          <p className="text-sm text-text-secondary">
            No devueltos (partidos): <span className="font-medium text-ink">{noDevueltosPorLiga.ads}</span>
          </p>
        </div>
      </div>

      {/* Ranking balones perdidos */}
      <p className="text-sm font-medium mb-2">Balones perdidos por entrenador</p>
      <div className="mb-8">
        {rankingPerdidos.length === 0 ? (
          <EmptyState
            compacta
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo="Sin balones perdidos"
            descripcion="No se han registrado balones perdidos en este periodo."
          />
        ) : (
          <div className="bg-surface border border-line rounded-lg p-4 flex flex-col gap-3">
            {rankingPerdidos.map((f) => (
              <RankingBar key={f.entrenador_id} etiqueta={f.nombre} valor={f.balones_perdidos} max={maxPerdidos} tono="error" />
            ))}
          </div>
        )}
      </div>

      {/* Ranking cumplimiento */}
      <p className="text-sm font-medium mb-2">Menor cumplimiento de registro</p>
      <div className="mb-8">
        <DataTable
          columnas={columnasCumplimiento}
          filas={rankingCumplimiento}
          claveFila={(f) => f.entrenador_id}
          estadoVacio={
            <p className="text-sm font-body text-text-secondary">Todo el mundo ha registrado sus sesiones en este periodo.</p>
          }
        />
      </div>

      {/* Ranking reasignaciones */}
      <p className="text-sm font-medium mb-2">Reasignaciones (entrenamientos y partidos cedidos a otra persona)</p>
      {rankingReasignaciones.length === 0 ? (
        <EmptyState
          compacta
          icono={<ArrowRight size={32} className="text-club" />}
          titulo="Sin reasignaciones"
          descripcion="No ha habido reasignaciones en este periodo."
        />
      ) : (
        <div className="bg-surface border border-line rounded-lg p-4 flex flex-col gap-3">
          {rankingReasignaciones.map((f) => (
            <RankingBar key={f.entrenador_id} etiqueta={f.nombre} valor={f.reasignaciones} max={maxReasignaciones} tono="advertencia" />
          ))}
        </div>
      )}
    </>
  )
}
