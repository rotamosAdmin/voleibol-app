'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SelectorMetodoAutenticacion from './SelectorMetodoAutenticacion'
import type { MetodoAutenticacion } from '@/lib/auth/constantesAuth'

export default function FormularioEntrenador() {
  const [nombre, setNombre] = useState('')
  const [metodo, setMetodo] = useState<MetodoAutenticacion>('email')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [comoAdmin, setComoAdmin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('Completa el nombre.')
      return
    }

    setError(null)
    setExito(false)
    setGuardando(true)

    const rol = comoAdmin ? 'admin' : 'entrenador'

    const respuesta = await fetch('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: nombre.trim(), metodo, email: email.trim(), username: username.trim(), rol }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? `No se ha podido invitar al ${comoAdmin ? 'administrador' : 'entrenador'}.`)
      return
    }

    setNombre('')
    setEmail('')
    setUsername('')
    setMetodo('email')
    setComoAdmin(false)
    setExito(true)
    router.refresh()
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor="entrenador-nombre">
        <input
          id="entrenador-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ana Ruiz"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <SelectorMetodoAutenticacion
        idPrefix="entrenador"
        metodo={metodo}
        onCambiarMetodo={setMetodo}
        email={email}
        onCambiarEmail={setEmail}
        username={username}
        onCambiarUsername={setUsername}
      />

      <label className="flex items-center gap-2 text-sm font-body text-ink">
        <input
          type="checkbox"
          checked={comoAdmin}
          onChange={(e) => setComoAdmin(e.target.checked)}
          className="rounded border-line"
        />
        Dar de alta como administrador (en vez de entrenador)
      </label>

      {error && <p className="text-sm font-body text-danger">{error}</p>}
      {exito && (
        <p className="text-sm font-body text-success">
          {metodo === 'usuario'
            ? 'Cuenta creada con la contraseña inicial. Debe cambiarla en su primer inicio de sesión.'
            : 'Invitación enviada. Recibirá un email para crear su contraseña.'}
        </p>
      )}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : comoAdmin ? 'Invitar administrador' : 'Invitar entrenador'}
      </PrimaryButton>
    </form>
  )
}
