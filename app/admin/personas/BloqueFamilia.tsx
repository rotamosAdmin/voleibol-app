import Link from 'next/link'
import { ChevronRight, Home } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import InfoBlock from '@/components/ui/InfoBlock'
import type { FamiliaTutorada } from '@/lib/personas/fichasPersonas'

type TutorDeLaPersona = { nombre: string; telefono: string | null; email: string | null }

function Rotulo({ children }: { children: string }) {
  return <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">{children}</p>
}

function EnlaceFicha({ href, nombre, sangrado = false }: { href: string; nombre: string; sangrado?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between gap-2 py-2 font-body text-sm text-info hover:underline ${sangrado ? 'pl-4' : ''}`}
    >
      {nombre}
      <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
    </Link>
  )
}

/**
 * Relación familiar de una persona en su ficha: como hija de una familia
 * (sus tutores y hermanos) y como tutora (bugfix #1073: las familias de las
 * que es tutora, con sus hijos). La comparten las fichas de deportista,
 * entrenador y árbitro.
 */
export default function BloqueFamilia({
  tutores = [],
  hermanos = [],
  familiasTutoradas,
}: {
  tutores?: TutorDeLaPersona[]
  hermanos?: { id: string; nombre: string }[]
  familiasTutoradas: FamiliaTutorada[]
}) {
  if (tutores.length === 0 && hermanos.length === 0 && familiasTutoradas.length === 0) {
    return (
      <EmptyState
        compacta
        icono={<Home size={32} className="text-club" />}
        titulo="Sin familia vinculada"
        descripcion="Esta persona no tiene ninguna familia vinculada todavía."
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {familiasTutoradas.length > 0 && (
        <div>
          <Rotulo>Tutor de</Rotulo>
          <div className="flex flex-col divide-y divide-line">
            {familiasTutoradas.map((familia) => (
              <div key={familia.familiaId}>
                <EnlaceFicha href={`/admin/personas/familias/${familia.familiaId}`} nombre={familia.nombre} />
                {familia.hijos.map((hijo) => (
                  <EnlaceFicha key={hijo.id} href={`/admin/personas/deportistas/${hijo.id}`} nombre={hijo.nombre} sangrado />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {tutores.length > 0 && (
        <div>
          <Rotulo>Tutores</Rotulo>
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
          <Rotulo>Hermanos / Familiares</Rotulo>
          <div className="flex flex-col divide-y divide-line">
            {hermanos.map((hermano) => (
              <EnlaceFicha key={hermano.id} href={`/admin/personas/deportistas/${hermano.id}`} nombre={hermano.nombre} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * «Relación familiar» de las fichas de entrenador y árbitro (bugfix #1073):
 * solo aparece si la persona es tutora de alguna familia.
 */
export function RelacionFamiliarDeTutor({ familiasTutoradas }: { familiasTutoradas: FamiliaTutorada[] }) {
  if (familiasTutoradas.length === 0) return null
  return (
    <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Relación familiar">
      <BloqueFamilia familiasTutoradas={familiasTutoradas} />
    </InfoBlock>
  )
}
