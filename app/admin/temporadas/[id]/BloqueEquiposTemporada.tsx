'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Plus, Users } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import KpiCard from '@/components/ui/KpiCard'
import PrimaryButton from '@/components/ui/PrimaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import {
  etiquetaCortaGenero,
  ordenarPorCategoria,
  resumenEquipos,
  tieneCompeticion,
  type EquipoTemporada,
} from '@/lib/temporadas/equiposDeTemporada'

/** Filas de «Equipos destacados» (mockup). */
export const MAX_EQUIPOS_DESTACADOS = 8

/**
 * Columna «Equipos de la temporada» (feature #753, mockup
 * `public/Mocks/seasons/Temporadas_Desktop.png`): cabecera de tarjeta como
 * `ConfiguracionTemporada` con «Gestionar equipos», tres `KpiCard`
 * compactas (totales / con competición / sin competición, esta en
 * `danger` y enlazada al listado filtrado solo si hay alguno) y «Equipos
 * destacados»: hasta 8, de mayor a menor categoría, con badges de
 * categoría y género. Client Component por `DataTable` (columnas con
 * funciones, issue #263).
 */
export default function BloqueEquiposTemporada({
  temporadaId,
  temporadaCerrada,
  equipos,
}: {
  temporadaId: string
  temporadaCerrada: boolean
  equipos: EquipoTemporada[]
}) {
  const router = useRouter()
  const hrefListado = `/admin/temporadas/${temporadaId}/equipos`
  const resumen = resumenEquipos(equipos)
  const destacados = ordenarPorCategoria(equipos).slice(0, MAX_EQUIPOS_DESTACADOS)

  const columnas: DataTableColumna<EquipoTemporada>[] = [
    {
      id: 'equipo',
      etiqueta: 'Equipo',
      render: (e) => (
        <span className="flex items-center gap-2">
          <VolleyballIcon size={18} className="shrink-0 text-ink" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-medium text-ink">{e.nombre}</span>
            {!tieneCompeticion(e) && <StatusBadge label="Sin competición" tono="advertencia" />}
          </span>
        </span>
      ),
    },
    { id: 'categoria', etiqueta: 'Categoría', render: (e) => <StatusBadge label={etiquetaDe(CATEGORIAS, e.categoria)} tono="info" /> },
    { id: 'genero', etiqueta: 'Género', render: (e) => <StatusBadge label={etiquetaCortaGenero(e.genero)} tono="neutral" /> },
  ]

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-club/10 text-club" aria-hidden="true">
          <Users size={24} />
        </span>
        {/* Título y botón en la misma fila y el subtítulo debajo a todo el
            ancho (mockup): con el botón como tercera columna, el subtítulo
            se partía en cinco líneas en un tercio de pantalla. */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h2 className="font-display text-lg font-bold uppercase leading-tight text-ink">Equipos de la temporada</h2>
            <PrimaryButton type="button" onClick={() => router.push(hrefListado)} className="h-9 shrink-0 px-3 text-sm">
              Gestionar equipos
            </PrimaryButton>
          </div>
          <p className="mt-1 font-body text-sm text-text-secondary">Gestiona los equipos que participan en esta temporada.</p>
        </div>
      </div>

      {equipos.length === 0 ? (
        <EmptyState
          compacta
          icono={<VolleyballIcon size={32} className="text-club" />}
          titulo="Sin equipos"
          descripcion="Todavía no hay ningún equipo en esta temporada."
          primario={
            temporadaCerrada
              ? undefined
              : { label: 'Nuevo equipo', icono: <Plus size={16} aria-hidden="true" />, onClick: () => router.push(`${hrefListado}?nuevo=1`) }
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-3 divide-x divide-line rounded-lg bg-club/5 py-1">
            <KpiCard compacta titulo="Equipos totales" valor={resumen.total} />
            <KpiCard compacta titulo="Equipos con competición" valor={resumen.conCompeticion} />
            <KpiCard
              compacta
              titulo="Sin competición"
              valor={resumen.sinCompeticion}
              estado={resumen.sinCompeticion > 0 ? 'error' : 'normal'}
              href={resumen.sinCompeticion > 0 ? `${hrefListado}?competicion=sin` : undefined}
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-body text-sm font-semibold text-ink">Equipos destacados</h3>
            <DataTable
              columnas={columnas}
              filas={destacados}
              claveFila={(e) => e.id}
              filaHref={(e) => `${hrefListado}/${e.id}`}
              pageSize={MAX_EQUIPOS_DESTACADOS}
              cabecera="texto"
              estadoVacio={null}
            />
            <Link href={hrefListado} className="flex items-center gap-1.5 self-start font-body text-sm font-medium text-club hover:underline">
              Ver todos los equipos
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </>
      )}
    </section>
  )
}
