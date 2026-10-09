'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SelectorMetodoAutenticacion from '../../SelectorMetodoAutenticacion'
import ContrasenaTemporalGenerada from '../../ContrasenaTemporalGenerada'
import type { MetodoAutenticacion } from '@/lib/auth/constantesAuth'

/**
 * Crear la cuenta de un deportista que ya existe sin ella (feature #579):
 * se dio de alta siendo menor de 14 y ya los ha cumplido. Mismo método de
 * acceso y mismo endpoint que el alta (`POST /api/deportistas` con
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
  const [metodo, setMetodo] = useState<MetodoAutenticacion>('email')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)

  async function crear() {
    setError(null)
    setGuardando(true)

    const respuesta = await fetch('/api/deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId, metodo, email: email.trim(), username: username.trim() }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido crear la cuenta.')
      return
    }
    if (resultado.contrasenaTemporal) {
      setContrasenaTemporal(resultado.contrasenaTemporal)
      return
    }
    onCreada()
  }

  if (contrasenaTemporal) {
    return (
      <Modal titulo="Crear cuenta" onCerrar={onCreada}>
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary">
            Cuenta creada. Hazle llegar esta contraseña temporal por otro medio: tendrá que cambiarla en su primer inicio
            de sesión.
          </p>
          <ContrasenaTemporalGenerada contrasena={contrasenaTemporal}>
            <PrimaryButton type="button" onClick={onCreada}>
              Cerrar
            </PrimaryButton>
          </ContrasenaTemporalGenerada>
        </div>
      </Modal>
    )
  }

  return (
    <Modal titulo="Crear cuenta" onCerrar={onCerrar}>
      <div className="flex flex-col gap-3">
        <SelectorMetodoAutenticacion
          idPrefix="cuenta-deportista"
          metodo={metodo}
          onCambiarMetodo={setMetodo}
          email={email}
          onCambiarEmail={setEmail}
          username={username}
          onCambiarUsername={setUsername}
        />
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="button" onClick={crear} disabled={guardando} className="self-end">
          {guardando ? 'Guardando…' : metodo === 'usuario' ? 'Crear cuenta' : 'Invitar deportista'}
        </PrimaryButton>
      </div>
    </Modal>
  )
}
