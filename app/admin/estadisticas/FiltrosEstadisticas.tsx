'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import FilterBar from '@/components/ui/FilterBar'
import PrimaryButton from '@/components/ui/PrimaryButton'

const OPCIONES_TIPO_LIGA = [
  { value: '', label: 'Todos' },
  { value: 'federado', label: 'Federado' },
  { value: 'ads', label: 'ADS' },
] as const

const CAMPO_DATE = 'h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none'

type FiltrosEstadisticasProps = {
  desde: string
  hasta: string
  tipoLiga: string
}

/**
 * Filtros de `/admin/estadisticas` (techdebt #408) — Desde/Hasta quedan
 * fuera de `FilterBar` (solo admite selects, no fechas); el estado sigue
 * siendo servidor: al enviar, navega con los mismos query params que antes
 * usaba el `<form method="GET">`, así la consulta SQL no cambia.
 */
export default function FiltrosEstadisticas({ desde, hasta, tipoLiga }: FiltrosEstadisticasProps) {
  const router = useRouter()
  const [valores, setValores] = useState({ desde, hasta, tipo_liga: tipoLiga })

  function aplicar(e: FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (valores.desde) params.set('desde', valores.desde)
    if (valores.hasta) params.set('hasta', valores.hasta)
    if (valores.tipo_liga) params.set('tipo_liga', valores.tipo_liga)
    router.push(`/admin/estadisticas?${params.toString()}`)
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
        filtros={[{ id: 'tipo_liga', etiqueta: 'Tipo de liga', opciones: OPCIONES_TIPO_LIGA }]}
        valores={valores}
        onCambiar={(id, valor) => setValores((v) => ({ ...v, [id]: valor }))}
      />
    </div>
  )
}
