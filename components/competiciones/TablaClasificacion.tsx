'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'

type TablaClasificacionProps = {
  filas: FilaClasificacion[]
  equipoPropioId: string
  claveFilaPrefix: string
  /** Solo # y Puntos, sin PJ/PG/PP — usado por `/familia` (issue #363). */
  simplificada?: boolean
}

/**
 * Bugfix #426: `columnas` incluye funciones `render`, que no pueden cruzar
 * el límite servidor→cliente de React Server Components. Las 3 pantallas de
 * rol (`/deportista`, `/familia`, `/entrenador/partido`, issue #363) las
 * construían dentro del propio Server Component y se las pasaban a
 * `DataTable` (`'use client'`), lo que rompía en Producción en cuanto había
 * clasificación sincronizada. Este componente es quien las construye,
 * dentro de su propio límite de cliente — mismo patrón que el resto de usos
 * de `DataTable` en la app (`*Explorer.tsx`, `Ficha*.tsx`,
 * `ModalCompeticion.tsx`), todos `'use client'`.
 */
export default function TablaClasificacion({ filas, equipoPropioId, claveFilaPrefix, simplificada = false }: TablaClasificacionProps) {
  const columnas: DataTableColumna<FilaClasificacion>[] = [
    { id: 'posicion', etiqueta: '#', render: (f) => f.posicion ?? '—' },
    {
      id: 'equipo',
      etiqueta: 'Equipo',
      render: (f) => (
        <span className={f.equipoId === equipoPropioId ? 'font-semibold text-club' : 'font-medium text-ink'}>{f.equipoNombre}</span>
      ),
    },
    { id: 'puntos', etiqueta: 'Puntos', render: (f) => f.puntos ?? '—' },
    ...(simplificada
      ? []
      : [
          { id: 'pj', etiqueta: 'PJ', render: (f) => f.partidosJugados ?? '—' } as DataTableColumna<FilaClasificacion>,
          { id: 'pg', etiqueta: 'PG', render: (f) => f.partidosGanados ?? '—' } as DataTableColumna<FilaClasificacion>,
          { id: 'pp', etiqueta: 'PP', render: (f) => f.partidosPerdidos ?? '—' } as DataTableColumna<FilaClasificacion>,
        ]),
  ]

  return (
    <DataTable
      columnas={columnas}
      filas={filas}
      claveFila={(f) => `${claveFilaPrefix}-${f.equipoNombre}`}
      estadoVacio={<p className="text-sm font-body text-text-secondary">Sin clasificación.</p>}
    />
  )
}
