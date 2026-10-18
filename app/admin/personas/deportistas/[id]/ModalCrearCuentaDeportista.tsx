'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import CampoEmailCuenta, { mensajeCuentaCreada } from '../../CampoEmailCuenta'
import ContrasenaTemporalGenerada from '../../ContrasenaTemporalGenerada'

/**
 * Crear la cuenta de un deportista que ya existe sin ella (feature #579):
 * se dio de alta siendo menor de 14 y ya los ha cumplido. Mismo email
 * opcional, usuario nominal (feature #144) y mismo endpoint que el alta (`POST /api/deportistas` con
 * `personaId`), que vuelve a comprobar la edad. Sin email, muestra una vez
 * la contraseña temporal antes de cerrar (feature #647).
 */
export default function ModalCrearCuentaDeportista({
  personaId,
  onCerrar,
  onCreada,
}: {
  personaId: string
  onCerrar: () => void
  onCreada: () => void
}) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [cuentaSinEmail, setCuentaSinEmail] = useState<{ username: string; contrasena: string } | null>(null)

  async function crear() {
    setError(null)
    setGuardando(true)

    const respuesta = await fetch('/api/deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId, email: email.trim() }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido crear la cuenta.')
      return
    }
    if (resultado.contrasenaTemporal) {
      setCuentaSinEmail({ username: resultado.username, contrasena: resultado.contrasenaTemporal })
      return
    }
    onCreada()
  }

  if (cuentaSinEmail) {
    return (
      <Modal titulo="Crear cuenta" onCerrar={onCreada} conCerrar>
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary">{mensajeCuentaCreada(cuentaSinEmail.username, false)}</p>
          <ContrasenaTemporalGenerada contrasena={cuentaSinEmail.contrasena}>
            <PrimaryButton type="button" onClick={onCreada}>
              Cerrar
            </PrimaryButton>
          </ContrasenaTemporalGenerada>
        </div>
      </Modal>
    )
  }

  return (
    <Modal titulo="Crear cuenta" onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-3">
        <CampoEmailCuenta idPrefix="cuenta-deportista" email={email} onCambiarEmail={setEmail} />
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="button" onClick={crear} disabled={guardando} className="self-end">
          {guardando ? 'Guardando…' : email.trim() ? 'Invitar deportista' : 'Crear cuenta'}
        </PrimaryButton>
      </div>
    </Modal>
  )
}
