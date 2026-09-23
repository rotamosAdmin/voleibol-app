'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import FilterBar from '@/components/ui/FilterBar'
import PrimaryButton from '@/components/ui/PrimaryButton'

const CAMPO_DATE = 'h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none'

type FiltrosReasignacionesProps = {
  desde: string
  hasta: string
  entrenador: string
  entrenadores: { id: string; nombre: string }[]
}

/**
 * Filtros de `/admin/reasignaciones` (techdebt #408) — mismo criterio que
 * `FiltrosEstadisticas`: Desde/Hasta fuera de `FilterBar` (solo selects),
 * estado servidor via query params, sin cambiar la consulta SQL.
 */
export default function FiltrosReasignaciones({ desde, hasta, entrenador, entrenadores }: FiltrosReasignacionesProps) {
  const router = useRouter()
  const [valores, setValores] = useState({ desde, hasta, entrenador })

  function aplicar(e: FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (valores.desde) params.set('desde', valores.desde)
    if (valores.hasta) params.set('hasta', valores.hasta)
    if (valores.entrenador) params.set('entrenador', valores.entrenador)
    router.push(`/admin/reasignaciones?${params.toString()}`)
  }

  return (
    <div className="mb-6 flex flex-wrap items-start gap-4">
      <form onSubmit={aplicar} className="flex flex-wrap items-end gap-4 rounded-lg border border-line bg-surface p-4">
        <FormField label="Desde" htmlFor="desde">
          <input
            id="desde"
            type="date"
            value={valores.desde}
            onChange={(e) => setValores((v) => ({ ...v, desde: e.target.value }))}
            className={CAMPO_DATE}
          />
        </FormField>
        <FormField label="Hasta" htmlFor="hasta">
          <input
            id="hasta"
            type="date"
            value={valores.hasta}
            onChange={(e) => setValores((v) => ({ ...v, hasta: e.target.value }))}
            className={CAMPO_DATE}
          />
        </FormField>
        <PrimaryButton type="submit">Filtrar</PrimaryButton>
      </form>

      <FilterBar
        filtros={[
          {
            id: 'entrenador',
            etiqueta: 'Entrenador (implicado)',
            opciones: [{ value: '', label: 'Todos' }, ...entrenadores.map((en) => ({ value: en.id, label: en.nombre }))],
          },
        ]}
        valores={valores}
        onCambiar={(id, valor) => setValores((v) => ({ ...v, [id]: valor }))}
      />
    </div>
  )
}
