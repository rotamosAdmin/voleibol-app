'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { registrarAcusePrivacidad } from '@/lib/actions/auth'
import PrimaryButton from '@/components/ui/PrimaryButton'
import BotonPrivacidad from '@/components/ui/BotonPrivacidad'
import { navegarConCargaCompleta } from '@/lib/navegacionCompleta'
import type { FilaPrimeraCapa } from '@/lib/textosLegales'
import type { HijoCubierto } from '@/lib/acuseTextosLegales'

type Props = {
  textoLegalId: string
  filas: FilaPrimeraCapa[]
  /** Hijos menores de 14 por los que también acusa (tutor). */
  hijos: HijoCubierto[]
}

export default function FormularioAcusePrivacidad({ textoLegalId, filas, hijos }: Props) {
  const [leido, setLeido] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function continuar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!leido) return

    setError(null)
    setGuardando(true)

    const resultado = await registrarAcusePrivacidad(textoLegalId)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      // Versión nueva publicada entretanto: recargar para enseñarla y volver
      // a pedir la casilla, que se marcó para la versión anterior.
      setLeido(false)
      // refresh-cliente: recarga tras un rechazo (versión nueva de la política publicada), no tras un éxito
      router.refresh()
      return
    }

    // Carga completa, no router.push('/'): ver navegarConCargaCompleta().
    navegarConCargaCompleta('/')
  }

  return (
    <form onSubmit={continuar} className="flex flex-col gap-4">
      {filas.length > 0 && (
        <dl className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
          {filas.map((fila) => (
            <div key={fila.etiqueta} className="flex flex-col gap-1 p-3">
              <dt className="font-display text-xs uppercase tracking-wide text-text-secondary">{fila.etiqueta}</dt>
              <dd className="font-body text-sm text-ink">{fila.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      <BotonPrivacidad className="self-start font-body text-sm text-club hover:underline">
        Leer la política de privacidad completa
      </BotonPrivacidad>

      {hijos.length > 0 && (
        <div className="flex flex-col gap-1 font-body text-sm text-ink">
          <p>Como tutor, también confirmas que se ha informado en nombre de:</p>
          <ul className="list-disc pl-5">
            {hijos.map((hijo) => (
              <li key={hijo.id}>{hijo.nombre}</li>
            ))}
          </ul>
        </div>
      )}

      <label className="flex items-start gap-2 font-body text-sm text-ink">
        <input
          type="checkbox"
          required
          checked={leido}
          onChange={(e) => setLeido(e.target.checked)}
          className="mt-0.5 rounded border-line"
        />
        He leído la información sobre protección de datos
      </label>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={!leido || guardando} className="w-full">
        {guardando ? 'Guardando…' : 'Continuar'}
      </PrimaryButton>
    </form>
  )
}
