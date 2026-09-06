'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { restablecerContrasena } from '@/lib/actions/auth'

export default function PaginaRestablecerContrasena() {
  const [contrasena, setContrasena] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  // El enlace de recuperación de Supabase lleva la sesión temporal en el
  // fragmento de la URL (después de "#"), que por diseño de los navegadores
  // nunca llega al servidor — solo el SDK del navegador puede leerlo
  // (detectSessionInUrl) y, con @supabase/ssr, sincronizarlo a la cookie que
  // luego lee crearClienteSupabaseServidor() dentro del Server Action. Sin
  // esta instancia (aunque no se use para ninguna llamada de datos, motivo
  // por el que se quitó en la techdebt #118), no hay ninguna sesión que
  // restablecerContrasena() pueda ver y updateUser() falla siempre — no es
  // una excepción de alcance de datos como la de FormularioIncidencia
  // (issue #70), sino una necesidad inherente de este flujo de enlace.
  useEffect(() => {
    crearClienteSupabase()
  }, [])

  async function guardarContrasena(evento: React.FormEvent) {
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

    const resultado = await restablecerContrasena(contrasena)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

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
          <span className="w-16 h-16 rounded-full bg-white shadow-sm flex items-center justify-center mb-3 overflow-hidden">
            <img src="/escudo.png" alt="Escudo del club" width={54} height={54} className="object-contain" />
          </span>
          <p className="font-display uppercase text-xs tracking-[0.15em] text-[var(--verde-oscuro)]/70">
            Club Voleibol
          </p>
          <h1 className="font-display uppercase text-lg font-semibold tracking-wide text-[var(--verde-oscuro)]">
            Collado Villalba
          </h1>
        </div>

        <form
          onSubmit={guardarContrasena}
          className="bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6"
        >
          <h2 className="font-display uppercase text-lg font-semibold tracking-wide text-[var(--tinta)] mb-1">
            Crea tu nueva contraseña
          </h2>
          <p className="text-sm text-gray-500 mb-6">Elige una contraseña de al menos 6 caracteres.</p>

          <label className="block text-sm text-gray-600 mb-1">Nueva contraseña</label>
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
      </div>
    </div>
  )
}
