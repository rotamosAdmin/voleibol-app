'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

export default function PaginaLogin() {
  const [email, setEmail] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function iniciarSesion(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setCargando(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: contrasena,
    })

    if (error) {
      setCargando(false)
      setError('Email o contraseña incorrectos.')
      return
    }

    // Un perfil desactivado no debe poder entrar aunque la contraseña sea
    // correcta, y el mensaje debe ser indistinguible del de credenciales
    // incorrectas (issue #8) — se comprueba el propio perfil (permitido por
    // RLS, id = auth.uid()) justo después de autenticarse.
    const { data: { user } } = await supabase.auth.getUser()
    const { data: perfil } = user
      ? await supabase.from('perfiles').select('activo').eq('id', user.id).single()
      : { data: null }

    if (perfil && !perfil.activo) {
      await fetch('/api/auth/registrar-intento-login-bloqueado', { method: 'POST' })
      await supabase.auth.signOut()
      setCargando(false)
      setError('Email o contraseña incorrectos.')
      return
    }

    setCargando(false)
    router.push('/')
    router.refresh()
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ backgroundColor: 'var(--verde-claro)' }}
    >
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-6">
          <span className="w-20 h-20 rounded-full bg-white shadow-sm flex items-center justify-center mb-3 overflow-hidden">
            <img src="/escudo.png" alt="Escudo del club" width={68} height={68} className="object-contain" />
          </span>
          <p className="font-display uppercase text-xs tracking-[0.15em] text-[var(--verde-oscuro)]/70">
            Club Voleibol
          </p>
          <h1 className="font-display uppercase text-xl font-semibold tracking-wide text-[var(--verde-oscuro)]">
            Collado Villalba
          </h1>
        </div>

        <form
          onSubmit={iniciarSesion}
          className="bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6"
        >
          <label className="block text-sm text-gray-600 mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2.5 mb-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--verde)] focus:border-transparent"
            placeholder="nombre@club.com"
          />

          <label className="block text-sm text-gray-600 mb-1">Contraseña</label>
          <input
            type="password"
            required
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2.5 mb-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--verde)] focus:border-transparent"
            placeholder="••••••••"
          />

          {error && (
            <p className="text-sm text-[var(--rojo)] mb-4">{error}</p>
          )}

          <button
            type="submit"
            disabled={cargando}
            className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-2.5 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
          >
            {cargando ? 'Entrando…' : 'Entrar'}
          </button>

          <a
            href="/recuperar-contrasena"
            className="block text-center text-xs text-gray-500 mt-4 hover:underline"
          >
            ¿Has olvidado tu contraseña?
          </a>
        </form>
      </div>
    </div>
  )
}
