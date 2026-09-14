'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function FormularioEntrenador() {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [comoAdmin, setComoAdmin] = useState(false)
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

    const rol = comoAdmin ? 'admin' : 'entrenador'

    const respuesta = await fetch('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: nombre.trim(), email: email.trim(), rol }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? `No se ha podido invitar al ${comoAdmin ? 'administrador' : 'entrenador'}.`)
      return
    }

    setNombre('')
    setEmail('')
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

      <FormField label="Email" htmlFor="entrenador-email">
        <input
          id="entrenador-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ana.ruiz@email.com"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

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
          Invitación enviada. Recibirá un email para crear su contraseña.
        </p>
      )}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Enviando invitación…' : comoAdmin ? 'Invitar administrador' : 'Invitar entrenador'}
      </PrimaryButton>
    </form>
  )
}
