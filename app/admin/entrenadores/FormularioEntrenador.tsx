'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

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
    <form onSubmit={invitar} className="bg-white border border-[#DCEAD1] rounded-xl p-4 flex flex-wrap gap-3 items-end">
      <div>
        <label className="block text-xs text-gray-600 mb-1">Nombre</label>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ana Ruiz"
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ana.ruiz@email.com"
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <label className="flex items-center gap-2 text-xs text-gray-600 pb-2">
        <input
          type="checkbox"
          checked={comoAdmin}
          onChange={(e) => setComoAdmin(e.target.checked)}
          className="rounded border-gray-300"
        />
        Dar de alta como administrador (en vez de entrenador)
      </label>

      <button
        type="submit"
        disabled={guardando}
        className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {guardando ? 'Enviando invitación…' : comoAdmin ? 'Invitar administrador' : 'Invitar entrenador'}
      </button>

      {error && <p className="text-sm text-[var(--rojo)] w-full">{error}</p>}
      {exito && (
        <p className="text-sm text-[var(--verde-oscuro)] w-full">
          Invitación enviada. Recibirá un email para crear su contraseña.
        </p>
      )}
    </form>
  )
}
