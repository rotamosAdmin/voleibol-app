'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'

type FormularioSolicitudProps = {
  volverHref: string
  volverEtiqueta: string
}

/**
 * Alta de una solicitud (issue #335) — mismo shell que
 * app/entrenador/incidencia/nueva/FormularioIncidencia.tsx (enlace de
 * vuelta, confirmación tras enviar), pero sin foto ni contexto: el área
 * responsable es fija (lib/operaciones/crearSolicitud.ts) y no hay ningún
 * objeto relacionado que seleccionar. Compartido entre entrenador y tutor
 * — app/familia/solicitud/nueva reimporta este mismo fichero, mismo patrón
 * que BotonCerrarSesion.
 */
export default function FormularioSolicitud({ volverHref, volverEtiqueta }: FormularioSolicitudProps) {
  const [descripcion, setDescripcion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [enviada, setEnviada] = useState(false)

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!descripcion.trim()) {
      setError('Describe la solicitud.')
      return
    }

    setError(null)
    setEnviando(true)
    const resultado = await crearSolicitud(descripcion)
    setEnviando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEnviada(true)
  }

  if (enviada) {
    return (
      <div className="flex items-center justify-center px-4 py-16">
        <div className="max-w-sm text-center">
          <p className="mb-4 font-body text-sm text-ink">Solicitud enviada. Un administrador la revisará.</p>
          <Link href={volverHref} className="font-body text-sm font-medium text-club underline">
            Volver
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Link href={volverHref} className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        {volverEtiqueta}
      </Link>

      <form onSubmit={enviar} className="flex flex-col gap-3">
        <FormField label="Descripción" htmlFor="solicitud-descripcion">
          <textarea
            id="solicitud-descripcion"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Solicitud de cambio de entrenamiento del martes"
            rows={4}
            className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>

        {error && <p className="text-sm font-body text-danger">{error}</p>}

        <PrimaryButton type="submit" tono="accion" disabled={enviando} className="self-end">
          {enviando ? 'Enviando…' : 'Enviar solicitud'}
        </PrimaryButton>
      </form>
    </div>
  )
}
