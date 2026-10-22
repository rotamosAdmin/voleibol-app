import Link from 'next/link'
import { ChevronRight, Home } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import type { DatosFichaDeportista } from './modeloFichaDeportista'

export default function BloqueFamilia({
  tutores,
  hermanos,
}: {
  tutores: DatosFichaDeportista['tutores']
  hermanos: DatosFichaDeportista['hermanos']
}) {
  if (tutores.length === 0 && hermanos.length === 0) {
    return (
      <EmptyState
        compacta
        icono={<Home size={32} className="text-club" />}
        titulo="Sin familia vinculada"
        descripcion="Este deportista no tiene ninguna cuenta familiar vinculada todavía."
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {tutores.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Tutores</p>
          <div className="flex flex-col divide-y divide-line">
            {tutores.map((tutor) => (
              <div key={tutor.nombre} className="flex flex-wrap items-center justify-between gap-2 py-2 font-body text-sm">
                <span className="font-medium text-ink">{tutor.nombre}</span>
                <span className="flex flex-wrap gap-3 text-text-secondary">
                  {tutor.telefono && <span>{tutor.telefono}</span>}
                  {tutor.email && <span>{tutor.email}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {hermanos.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Hermanos / Familiares</p>
          <div className="flex flex-col divide-y divide-line">
            {hermanos.map((hermano) => (
              <Link
                key={hermano.id}
                href={`/admin/personas/deportistas/${hermano.id}`}
                className="flex items-center justify-between gap-2 py-2 font-body text-sm text-info hover:underline"
              >
                {hermano.nombre}
                <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
