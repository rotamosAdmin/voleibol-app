'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function FormularioJugador() {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim() || !email.trim()) {
      setError('Completa nombre y email.')
      return
    }

    setError(null)
    setExito(false)
    setGuardando(true)

    const respuesta = await fetch('/api/jugadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: nombre.trim(), email: email.trim() }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido invitar al jugador.')
      return
    }

    setNombre('')
    setEmail('')
    setExito(true)
    router.refresh()
  }

  return (
    <form
      onSubmit={invitar}
      className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4"
    >
      <div className="w-full sm:w-auto">
        <FormField label="Nombre" htmlFor="jugador-nombre">
          <input
            id="jugador-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ana Ruiz"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      </div>

      <div className="w-full sm:w-auto">
        <FormField label="Email" htmlFor="jugador-email">
          <input
            id="jugador-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ana.ruiz@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      </div>

      <PrimaryButton type="submit" disabled={guardando}>
        {guardando ? 'Enviando invitación…' : 'Invitar jugador'}
      </PrimaryButton>

      {error && <p className="w-full text-sm font-body text-danger">{error}</p>}
      {exito && (
        <p className="w-full text-sm font-body text-success">
          Invitación enviada. Recibirá un email para crear su contraseña.
        </p>
      )}
    </form>
  )
}
