'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import IncidentForm from '@/components/ui/IncidentForm'
import { cargarContextoIncidencia, crearIncidencia, type ContextoIncidencia, type PabellonIncidencia } from './actions'

export default function FormularioIncidencia() {
  const searchParams = useSearchParams()
  const sesionId = searchParams.get('sesionId')
  const partidoId = searchParams.get('partidoId')
  const router = useRouter()

  const [cargando, setCargando] = useState(true)
  const [contexto, setContexto] = useState<ContextoIncidencia | null>(null)
  const [pabellones, setPabellones] = useState<PabellonIncidencia[]>([])
  const [resultado, setResultado] = useState<{ avisoFoto: string | null } | null>(null)

  const mode = sesionId || partidoId ? 'training' : 'general'

  useEffect(() => {
    async function cargar() {
      const { contexto, pabellones } = await cargarContextoIncidencia(sesionId, partidoId)
      if (contexto) setContexto(contexto)
      if (pabellones.length > 0) setPabellones(pabellones)
      setCargando(false)
    }
    cargar()
  }, [sesionId, partidoId])

  const volver = sesionId
    ? { href: `/entrenador/sesion/${sesionId}`, etiqueta: 'Volver al entrenamiento' }
    : { href: '/entrenador', etiqueta: mode === 'training' ? 'Volver al inicio' : 'Volver al menú' }

  if (cargando) {
    return <div className="flex items-center justify-center py-16 font-body text-sm text-text-secondary">Cargando…</div>
  }

  if (resultado) {
    return (
      <div className="flex items-center justify-center px-4 py-16">
        <div className="max-w-sm text-center">
          <p className="mb-2 font-body text-sm text-ink">Incidencia enviada. Gracias por avisar.</p>
          {resultado.avisoFoto && (
            <p className="mb-4 rounded-lg bg-competicion/20 px-3 py-2 text-left font-body text-xs text-ink">
              La foto no se ha podido adjuntar ({resultado.avisoFoto}). Queda anotado que
              querías enviar una — si es importante, coméntaselo directamente al gestor de material.
            </p>
          )}
          <button onClick={() => router.push('/entrenador')} className="font-body text-sm font-medium text-club underline">
            Volver
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Link href={volver.href} className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        {volver.etiqueta}
      </Link>

      <IncidentForm
        mode={mode}
        contexto={contexto ?? undefined}
        pabellones={pabellones}
        onSubmit={async (datos) => {
          const resultadoEnvio = await crearIncidencia({
            sesionId,
            partidoId,
            ...datos,
          })

          if (!resultadoEnvio.ok) return { ok: false, error: resultadoEnvio.error }

          setResultado({ avisoFoto: resultadoEnvio.avisoFoto })
          return { ok: true }
        }}
      />
    </div>
  )
}
