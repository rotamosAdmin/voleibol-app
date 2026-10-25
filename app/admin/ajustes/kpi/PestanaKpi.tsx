'use client'

import { ChartColumn } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import KpiCard from '@/components/ui/KpiCard'
import type { ResumenVisitas } from '@/lib/webPublica/visitas'

type FilaVisitas = { id: string; etiqueta: string; ultimos7: number; ultimos30: number }

const ETIQUETAS = { partidos: 'Partidos', clasificacion: 'Clasificación' } as const

const numero = (n: number) => n.toLocaleString('es-ES')

const COLUMNAS: DataTableColumna<FilaVisitas>[] = [
  { id: 'pagina', etiqueta: 'Página', render: (f) => <span className="font-semibold text-ink">{f.etiqueta}</span> },
  { id: 'ultimos7', etiqueta: 'Últimos 7 días', render: (f) => numero(f.ultimos7) },
  { id: 'ultimos30', etiqueta: 'Últimos 30 días', render: (f) => numero(f.ultimos30) },
]

/**
 * Ajustes › KPI (feature #774): visitas de la web pública
 * (`rotamos.github.io/<slug>/`) de los últimos 7 y 30 días, por página y en
 * total. Es un recuento agregado y orientativo, sin cookies ni datos de quien
 * visita: no cuenta personas distintas ni bots conocidos. Sin mockup: solo
 * componentes existentes (`KpiCard` compacta, `DataTable`, `EmptyState`).
 */
export default function PestanaKpi({ resumen }: { resumen: ResumenVisitas }) {
  const total7 = resumen.paginas.reduce((suma, p) => suma + p.ultimos7, 0)
  const total30 = resumen.paginas.reduce((suma, p) => suma + p.ultimos30, 0)
  const filas: FilaVisitas[] = [
    ...resumen.paginas.map((p) => ({ id: p.pagina, etiqueta: ETIQUETAS[p.pagina], ultimos7: p.ultimos7, ultimos30: p.ultimos30 })),
    { id: 'total', etiqueta: 'Total', ultimos7: total7, ultimos30: total30 },
  ]

  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Visitas de la web pública</h2>
      <p className="mt-1 text-sm font-body text-text-secondary">
        Cuántas veces se han abierto los partidos y la clasificación de la web pública. Recuento orientativo, sin cookies ni
        datos de quien visita.
      </p>

      <div className="mt-6">
        {resumen.hayVisitas ? (
          <>
            <div className="grid grid-cols-2 divide-x divide-line rounded-lg bg-club/5 py-1">
              <KpiCard compacta titulo="Últimos 7 días" valor={numero(total7)} />
              <KpiCard compacta titulo="Últimos 30 días" valor={numero(total30)} />
            </div>
            <div className="mt-6">
              <DataTable
                columnas={COLUMNAS}
                filas={filas}
                claveFila={(f) => f.id}
                estadoVacio={null}
                cabecera="texto"
                renderMobile={(f) => (
                  <div className="flex items-baseline justify-between gap-3 rounded-lg border border-line bg-surface p-3">
                    <span className="text-sm font-semibold font-body text-ink">{f.etiqueta}</span>
                    <span className="text-sm font-body text-text-secondary">
                      {numero(f.ultimos7)} en 7 días · {numero(f.ultimos30)} en 30
                    </span>
                  </div>
                )}
              />
            </div>
          </>
        ) : (
          <EmptyState
            compacta
            icono={<ChartColumn size={32} strokeWidth={1.75} className="text-club" />}
            titulo="Todavía no hay visitas"
            descripcion="Cuando alguien abra la web pública del club, aquí verás cuántas visitas tiene cada página."
          />
        )}
      </div>
    </section>
  )
}
