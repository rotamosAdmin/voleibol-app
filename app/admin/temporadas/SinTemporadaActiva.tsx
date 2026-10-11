'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import ModalNuevaTemporada from './ModalNuevaTemporada'
import ModalActivarTemporada from './ModalActivarTemporada'

/**
 * Temporadas sin temporada activa (feature #749): `EmptyState` con «Nueva
 * temporada» y, si hay temporadas no cerradas, «Activar temporada» (elige
 * cuál y navega a ella). El selector de la cabecera sigue dejando consultar
 * las demás.
 */
export default function SinTemporadaActiva({ activables }: { activables: TemporadaResumen[] }) {
  const router = useRouter()
  const [modal, setModal] = useState<'nueva' | 'activar' | null>(null)

  return (
    <>
      <EmptyState
        icono={<CalendarDays size={48} className="text-club" />}
        titulo="Sin temporada activa"
        descripcion="Crea una temporada nueva o activa una existente para empezar a configurarla."
        primario={{ label: 'Nueva temporada', onClick: () => setModal('nueva') }}
        secundario={activables.length > 0 ? { label: 'Activar temporada', onClick: () => setModal('activar') } : undefined}
      />

      {modal === 'nueva' && <ModalNuevaTemporada onCerrar={() => setModal(null)} />}
      {modal === 'activar' && (
        <ModalActivarTemporada
          candidatas={activables}
          onCerrar={() => setModal(null)}
          onActivada={(id) => router.push(`/admin/temporadas/${id}`)}
        />
      )}
    </>
  )
}
