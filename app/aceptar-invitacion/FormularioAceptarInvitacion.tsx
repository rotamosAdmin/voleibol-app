'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { aceptarInvitacion } from '@/lib/actions/auth'

export default function FormularioAceptarInvitacion({ token }: { token: string }) {
  const [contrasena, setContrasena] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function crearContrasena(evento: React.FormEvent) {
    evento.preventDefault()

    if (contrasena.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.')
      return
    }
    if (contrasena !== confirmar) {
      setError('Las dos contraseñas no coinciden.')
      return
    }

    setError(null)
    setGuardando(true)

    const resultado = await aceptarInvitacion(token, contrasena)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.push('/')
    router.refresh()
  }

  return (
    <form
      onSubmit={crearContrasena}
      className="bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6"
    >
      <h2 className="font-display uppercase text-lg font-semibold tracking-wide text-[var(--tinta)] mb-1">
        Crea tu contraseña
      </h2>
      <p className="text-sm text-gray-500 mb-6">
        Te han invitado como entrenador/a. Elige una contraseña de al menos 6 caracteres para entrar por primera vez.
      </p>

      <label className="block text-sm text-gray-600 mb-1">Contraseña</label>
      <input
        type="password"
        required
        value={contrasena}
        onChange={(e) => setContrasena(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 mb-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--verde)] focus:border-transparent"
        placeholder="••••••••"
      />

      <label className="block text-sm text-gray-600 mb-1">Repite la contraseña</label>
      <input
        type="password"
        required
        value={confirmar}
        onChange={(e) => setConfirmar(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 mb-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--verde)] focus:border-transparent"
        placeholder="••••••••"
      />

      {error && <p className="text-sm text-[var(--rojo)] mb-4">{error}</p>}

      <button
        type="submit"
        disabled={guardando}
        className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-2.5 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
      >
        {guardando ? 'Guardando…' : 'Guardar contraseña y entrar'}
      </button>
    </form>
  )
}
