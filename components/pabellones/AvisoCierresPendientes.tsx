'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardCheck } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ChecklistCierreModal from '@/components/pabellones/ChecklistCierreModal'
import type { CierrePendienteUsuario } from '@/lib/pabellones/cierrePabellon'
import { formatearDiaCalendario } from '@/lib/formatoFecha'

/**
 * Feature #450: aviso en el dashboard del Entrenador de las checklists de
 * cierre que tiene pendientes — porque otro entrenador se la reasignó o
 * porque el último entrenamiento se cerró solo (issue #32). No aparece si no
 * hay ninguna.
 */
export default function AvisoCierresPendientes({ cierres }: { cierres: CierrePendienteUsuario[] }) {
  const router = useRouter()
  const [abierto, setAbierto] = useState<string | null>(null)

  if (cierres.length === 0) return null

  function alTerminar() {
    setAbierto(null)
    router.refresh()
  }

  return (
    <section aria-label="Checklists de cierre pendientes" className="flex flex-col gap-2">
      {cierres.map((cierre) => (
        <div key={cierre.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
          <ClipboardCheck size={24} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-body text-sm font-semibold text-ink">Checklist de cierre pendiente</p>
            <p className="font-body text-xs text-text-secondary">
              {cierre.pabellonNombre} · {formatearDiaCalendario(cierre.fecha, { day: '2-digit', month: '2-digit' })}
            </p>
          </div>
          <PrimaryButton type="button" onClick={() => setAbierto(cierre.id)} className="h-9 px-3 text-sm">
            Completar
          </PrimaryButton>
        </div>
      ))}
      {abierto && (
        <ChecklistCierreModal
          objetivo={{ tipo: 'pendiente', id: abierto }}
          onCerrar={() => setAbierto(null)}
          onCompletado={alTerminar}
          onReasignado={alTerminar}
        />
      )}
    </section>
  )
}
