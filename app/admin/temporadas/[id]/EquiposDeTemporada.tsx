'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { CATEGORIAS, GENEROS, etiquetaDe } from '@/lib/clasificacionEquipos'

export type EquipoDeTemporada = { id: string; nombre: string; categoria: string | null; genero: string | null }

/**
 * `DataTable` es un Client Component: sus columnas llevan funciones
 * (`render`/`valorOrden`) que no se pueden pasar desde un Server Component
 * (issue #263, error real en runtime — "Functions cannot be passed directly
 * to Client Components"). Este wrapper recibe solo los datos serializables
 * y construye las columnas aquí, mismo patrón que `PersonasExplorer`/
 * `FichaDeportista`.
 */
export default function EquiposDeTemporada({ equipos, temporadaId }: { equipos: EquipoDeTemporada[]; temporadaId: string }) {
  const columnas: DataTableColumna<EquipoDeTemporada>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (e) => e.nombre, render: (e) => <span className="font-medium text-ink">{e.nombre}</span> },
    { id: 'categoria', etiqueta: 'Categoría', ordenable: true, valorOrden: (e) => e.categoria ?? '', render: (e) => etiquetaDe(CATEGORIAS, e.categoria) },
    { id: 'genero', etiqueta: 'Género', ordenable: true, valorOrden: (e) => e.genero ?? '', render: (e) => etiquetaDe(GENEROS, e.genero) },
  ]

  return (
    <DataTable
      columnas={columnas}
      filas={equipos}
      claveFila={(e) => e.id}
      filaHref={(e) => `/admin/temporadas/${temporadaId}/equipos/${e.id}`}
      estadoVacio={<p className="text-sm font-body text-text-secondary">Todavía no hay ningún equipo vinculado a esta temporada.</p>}
    />
  )
}
