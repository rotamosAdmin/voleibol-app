'use client'

import { FormEvent, useState, type ComponentProps } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import FilterBar from '@/components/ui/FilterBar'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { CampoTexto } from '@/components/ui/Campo'

type FiltrosPorFechasProps = {
  /** Ruta a la que navega al filtrar, p. ej. `/admin/estadisticas`. */
  ruta: string
  desde: string
  hasta: string
  /** Filtros de `FilterBar` y su valor inicial (`id` → valor): viajan como query param con su `id`. */
  filtros: ComponentProps<typeof FilterBar>['filtros']
  valoresIniciales: Record<string, string>
}

/**
 * Filtros de un listado por intervalo de fechas más selects (techdebt #408 y
 * #908): Desde/Hasta quedan fuera de `FilterBar` (solo admite selects); el
 * estado sigue siendo servidor — al enviar, navega con los query params
 * `desde`, `hasta` y uno por filtro, así la consulta SQL no cambia.
 */
export default function FiltrosPorFechas({ ruta, desde, hasta, filtros, valoresIniciales }: FiltrosPorFechasProps) {
  const router = useRouter()
  const [valores, setValores] = useState<Record<string, string>>({ desde, hasta, ...valoresIniciales })

  function aplicar(e: FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    for (const clave of ['desde', 'hasta', ...filtros.map((f) => f.id)]) {
      if (valores[clave]) params.set(clave, valores[clave])
    }
    router.push(`${ruta}?${params.toString()}`)
  }

  return (
    <div className="mb-6 flex flex-wrap items-start gap-4">
      <form onSubmit={aplicar} className="flex flex-wrap items-end gap-4 rounded-lg border border-line bg-surface p-4">
        <FormField label="Desde" htmlFor="desde">
          <CampoTexto
            id="desde"
            type="date"
            value={valores.desde}
            onChange={(e) => setValores((v) => ({ ...v, desde: e.target.value }))}
          />
        </FormField>
        <FormField label="Hasta" htmlFor="hasta">
          <CampoTexto
            id="hasta"
            type="date"
            value={valores.hasta}
            onChange={(e) => setValores((v) => ({ ...v, hasta: e.target.value }))}
          />
        </FormField>
        <PrimaryButton type="submit">Filtrar</PrimaryButton>
      </form>

      <FilterBar filtros={filtros} valores={valores} onCambiar={(id, valor) => setValores((v) => ({ ...v, [id]: valor }))} />
    </div>
  )
}
