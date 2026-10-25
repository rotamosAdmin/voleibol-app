'use client'

import { useMemo, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import FilterBar from '@/components/ui/FilterBar'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import FiltrosPartidosMovil from '@/components/partidos/FiltrosPartidosMovil'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'
import FilaPartidoLiga from './FilaPartidoLiga'
import ModalResultadoPartidoLiga from './ModalResultadoPartidoLiga'

const TODOS = 'todos'
const POR_JUGAR = 'por-jugar'

/** Filas que se pintan de entrada y que añade cada «Mostrar más». */
const FILAS_POR_TANDA = 30

const OPCIONES_ESTADO = [
  { value: POR_JUGAR, label: 'Por jugar' },
  { value: 'en_curso', label: 'En curso' },
  { value: 'finalizado', label: 'Finalizados' },
  { value: 'no_jugado', label: 'No jugados' },
  { value: TODOS, label: 'Todos' },
] as const

function coincide(p: PartidoLigaVista, filtros: Record<string, string>): boolean {
  if (filtros.liga !== TODOS && p.ligaId !== filtros.liga) return false
  if (filtros.jornada !== TODOS && String(p.jornadaNumero) !== filtros.jornada) return false
  if (filtros.estado === POR_JUGAR) return p.estado === 'pendiente' || p.estado === 'en_curso'
  return filtros.estado === TODOS || p.estado === filtros.estado
}

/**
 * Partidos de las ligas del club (feature #831), en la misma ventana que el
 * módulo Partidos (`PartidosExplorer`): barra de filtros (liga, jornada y
 * estado; «Por jugar» al entrar), la lista de filas por fecha ascendente y,
 * al abrir una, el modal para llevar el partido y anotar sus sets. Sin
 * clasificación ni datos de personas. `puedeAnular` (organizador: admin y
 * director técnico) añade «No presentado» al modal y `puedeCorregir` (solo el
 * admin, feature #1019), «Corregir resultado» en un finalizado. `soloAsignados` (feature
 * #875: un árbitro solo ve lo que tiene asignado) cambia el aviso de la lista
 * vacía.
 */
export default function PartidosLigaExplorer({
  partidos,
  puedeAnular,
  puedeCorregir = false,
  soloAsignados = false,
}: {
  partidos: PartidoLigaVista[]
  puedeAnular: boolean
  puedeCorregir?: boolean
  soloAsignados?: boolean
}) {
  const [filtros, setFiltros] = useState<Record<string, string>>({ liga: TODOS, jornada: TODOS, estado: POR_JUGAR })
  const [abiertoId, setAbiertoId] = useState<string | null>(null)
  const [filasVisibles, setFilasVisibles] = useState(FILAS_POR_TANDA)

  const ligas = useMemo(() => {
    const porId = new Map(partidos.map((p) => [p.ligaId, p.ligaNombre]))
    return [...porId.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
  }, [partidos])
  const jornadas = useMemo(() => {
    const base = filtros.liga === TODOS ? partidos : partidos.filter((p) => p.ligaId === filtros.liga)
    return [...new Set(base.map((p) => p.jornadaNumero))].sort((a, b) => a - b)
  }, [partidos, filtros.liga])

  const visibles = useMemo(() => partidos.filter((p) => coincide(p, filtros)), [partidos, filtros])
  const abierto = abiertoId ? (partidos.find((p) => p.id === abiertoId) ?? null) : null

  const definicionFiltros = [
    { id: 'liga', etiqueta: 'Liga', opciones: [{ value: TODOS, label: 'Todas' }, ...ligas.map(([id, nombre]) => ({ value: id, label: nombre }))] },
    { id: 'jornada', etiqueta: 'Jornada', opciones: [{ value: TODOS, label: 'Todas' }, ...jornadas.map((n) => ({ value: String(n), label: `Jornada ${n}` }))] },
    { id: 'estado', etiqueta: 'Estado', opciones: OPCIONES_ESTADO },
  ]

  function aplicar(cambios: Record<string, string>) {
    const nuevos = { ...filtros, ...cambios }
    // Otra liga puede no tener la jornada elegida: se vuelve a «Todas».
    if (cambios.liga && cambios.liga !== filtros.liga && !cambios.jornada) nuevos.jornada = TODOS
    setFiltros(nuevos)
    setFilasVisibles(FILAS_POR_TANDA)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="hidden md:block">
        <FilterBar filtros={definicionFiltros} valores={filtros} onCambiar={(id, valor) => aplicar({ [id]: valor })} resultados={visibles.length} />
      </div>
      <div className="md:hidden">
        <FiltrosPartidosMovil
          intervalo="temporada"
          periodo={null}
          filtros={definicionFiltros}
          valores={filtros}
          resultados={visibles.length}
          onAplicar={aplicar}
        />
      </div>

      <section className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="flex items-center gap-3 pb-2">
          <CalendarDays size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h2 className="font-body text-base font-bold text-ink">Partidos de liga</h2>
        </div>

        {partidos.length === 0 ? (
          <EmptyState
            compacta
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo={soloAsignados ? 'Sin partidos asignados' : 'Sin partidos de liga'}
            descripcion={
              soloAsignados
                ? 'Todavía no tienes partidos asignados. Cuando el organizador te asigne una liga, una jornada o partidos, aparecerán aquí.'
                : 'Todavía no hay jornadas programadas en ninguna liga.'
            }
          />
        ) : visibles.length === 0 ? (
          <EmptyState
            compacta
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo="Sin partidos"
            descripcion="No hay partidos con estos filtros."
            primario={{ label: 'Quitar filtros', onClick: () => aplicar({ liga: TODOS, jornada: TODOS, estado: TODOS }) }}
          />
        ) : (
          <>
            <ul>
              {visibles.slice(0, filasVisibles).map((partido) => (
                <li key={partido.id} className="border-b border-line last:border-b-0">
                  <FilaPartidoLiga partido={partido} onAbrir={() => setAbiertoId(partido.id)} />
                </li>
              ))}
            </ul>
            {visibles.length > filasVisibles && (
              <button
                type="button"
                onClick={() => setFilasVisibles((n) => n + FILAS_POR_TANDA)}
                className="mt-3 w-full rounded-lg border border-line py-2 font-body text-sm font-medium text-club hover:bg-marfil"
              >
                Mostrar más ({visibles.length - filasVisibles})
              </button>
            )}
          </>
        )}
      </section>

      {abierto && (
        // Se vuelve a montar al cambiar el estado o el marcador: así el modal arranca con los datos guardados.
        <ModalResultadoPartidoLiga
          key={`${abierto.id}-${abierto.estado}-${abierto.sets.length}`}
          partido={abierto}
          puedeAnular={puedeAnular}
          puedeCorregir={puedeCorregir}
          onCerrar={() => setAbiertoId(null)}
        />
      )}
    </div>
  )
}
