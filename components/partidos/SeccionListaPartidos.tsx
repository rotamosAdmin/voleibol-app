import { CalendarDays } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlaceIrATemporada from '@/components/competiciones/EnlaceIrATemporada'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ReactNode } from 'react'
import FilaPartidoModulo from './FilaPartidoModulo'

type Props = {
  /** Todos los partidos del intervalo, antes de filtrar. */
  total: number
  /** Los que dejan pasar los filtros, con jugados incluidos. */
  filtrados: number
  visibles: PartidoAdmin[]
  filasVisibles: number
  sinTemporada: boolean
  mostrarJugados: boolean
  conPosicion: boolean
  errorActualizar: { texto: string; enlace?: string } | null
  onCambiarJugados: (mostrar: boolean) => void
  onQuitarFiltros: () => void
  onMostrarMas: () => void
  onAbrir: (partido: PartidoAdmin) => void
  accionesFila: (partido: PartidoAdmin) => ReactNode
}

function Vacio({ titulo, descripcion, primario }: { titulo: string; descripcion: string; primario?: { label: string; onClick: () => void } }) {
  return <EmptyState compacta icono={<VolleyballIcon size={32} className="text-club" />} titulo={titulo} descripcion={descripcion} primario={primario} />
}

/** Columna izquierda del módulo: cabecera, aviso de error, estados vacíos y la lista de filas por tandas. */
export default function SeccionListaPartidos({
  total,
  filtrados,
  visibles,
  filasVisibles,
  sinTemporada,
  mostrarJugados,
  conPosicion,
  errorActualizar,
  onCambiarJugados,
  onQuitarFiltros,
  onMostrarMas,
  onAbrir,
  accionesFila,
}: Props) {
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-x-3 pb-2">
        <CalendarDays size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
        <h2 className="font-body text-base font-bold text-ink">Partidos</h2>
        {/* Feature #807: fuera de la barra de filtros, para que no crezca; igual en escritorio y móvil. */}
        {!sinTemporada && total > 0 && (
          <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 font-body text-sm text-ink">
            <input
              type="checkbox"
              checked={!mostrarJugados}
              onChange={(e) => onCambiarJugados(!e.target.checked)}
              className="h-4 w-4 shrink-0 accent-club"
            />
            Ocultar partidos jugados
          </label>
        )}
      </div>

      {errorActualizar && (
        <p role="alert" className="pb-2 font-body text-sm text-danger">
          {errorActualizar.texto}
          {errorActualizar.enlace && (
            <>
              {' '}
              <EnlaceIrATemporada href={errorActualizar.enlace} />
            </>
          )}
        </p>
      )}

      {sinTemporada ? (
        <Vacio titulo="Sin temporada activa" descripcion="No hay ninguna temporada activa de la que mostrar partidos." />
      ) : total === 0 ? (
        <Vacio titulo="Sin partidos" descripcion="No hay partidos en este intervalo." />
      ) : filtrados === 0 ? (
        // Feature #758: hay partidos, pero los filtros los ocultan todos.
        // Texto mínimo (no se leen instrucciones) y quitarlos de un clic.
        <Vacio titulo="Demasiados filtros" descripcion="No hay partidos con estos filtros." primario={{ label: 'Quitar filtros', onClick: onQuitarFiltros }} />
      ) : visibles.length === 0 ? (
        // Feature #807: solo quedan partidos jugados, ocultos por la casilla.
        <Vacio
          titulo="Sin partidos pendientes"
          descripcion="Los partidos de este periodo ya se han jugado."
          primario={{ label: 'Mostrar jugados', onClick: () => onCambiarJugados(true) }}
        />
      ) : (
        <>
          <ul>
            {visibles.slice(0, filasVisibles).map((partido) => (
              <li key={partido.id} className="border-b border-line last:border-b-0">
                <FilaPartidoModulo partido={partido} onAbrir={() => onAbrir(partido)} acciones={accionesFila(partido)} huecoAcciones conPosicion={conPosicion} />
              </li>
            ))}
          </ul>
          {visibles.length > filasVisibles && (
            <button
              type="button"
              onClick={onMostrarMas}
              className="mt-3 w-full rounded-lg border border-line py-2 font-body text-sm font-medium text-club hover:bg-marfil"
            >
              Mostrar más ({visibles.length - filasVisibles})
            </button>
          )}
        </>
      )}
    </section>
  )
}
