'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import PrimaryButton from '@/components/ui/PrimaryButton'
import type { PersonaVinculable } from '../../SelectorPersonaExistente'
import CamposTutor, { useTutorNuevoOExistente } from '../../CamposTutor'
import { mensajeCuentaCreada } from '../../CampoEmailCuenta'
import ContrasenaTemporalGenerada from '../../ContrasenaTemporalGenerada'

export default function FormularioAnadirTutor({
  familiaId,
  personasVinculables,
  onCerrar,
}: {
  familiaId: string
  personasVinculables: PersonaVinculable[]
  onCerrar: () => void
}) {
  const tutor = useTutorNuevoOExistente()
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [cuentaSinEmail, setCuentaSinEmail] = useState<{ username: string; contrasena: string } | null>(null)
  const router = useRouter()

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    const falta = tutor.falta()
    if (falta) {
      setError(falta)
      return
    }

    setError(null)
    setGuardando(true)

    const cuerpo = tutor.cuerpo()

    const respuesta = await fetch(`/api/familias/${familiaId}/tutores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido añadir al tutor.')
      return
    }

    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
    // Sin email (feature #647): antes de cerrar, se muestra una vez la
    // contraseña temporal de la cuenta nueva, con su usuario (feature #144).
    if (resultado.contrasenaTemporal) {
      setCuentaSinEmail({ username: resultado.username, contrasena: resultado.contrasenaTemporal })
      return
    }
    onCerrar()
  }

  if (cuentaSinEmail) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-text-secondary">{mensajeCuentaCreada(cuentaSinEmail.username, false)}</p>
        <ContrasenaTemporalGenerada contrasena={cuentaSinEmail.contrasena}>
          <PrimaryButton type="button" onClick={onCerrar}>
            Cerrar
          </PrimaryButton>
        </ContrasenaTemporalGenerada>
      </div>
    )
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <CamposTutor tutor={tutor} personasVinculables={personasVinculables} idPrefix="tutor" onCambiarModo={() => setError(null)} />

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : tutor.modo === 'existente' ? 'Vincular tutor' : 'Invitar tutor'}
      </PrimaryButton>

    </form>
  )
}
