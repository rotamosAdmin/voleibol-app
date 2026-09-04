'use client'

import { useState } from 'react'
import { crearClienteSupabase } from '@/lib/supabaseClient'

export default function PaginaRecuperarContrasena() {
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const supabase = crearClienteSupabase()

  async function solicitarEnlace(evento: React.FormEvent) {
    evento.preventDefault()
    if (!email.trim()) return

    setEnviando(true)

    // Un perfil desactivado no debe recibir el correo de restablecimiento,
    // pero la pantalla debe mostrar el mismo mensaje de éxito genérico que
    // para cualquier otro email (issue #8) — la comprobación por email, sin
    // sesión todavía, se resuelve en una ruta API con service role. Si esa
    // comprobación falla por cualquier motivo (red, ruta caída...), no debe
    // dejar el botón colgado ni cambiar el mensaje: se trata como "no
    // bloqueado" y se sigue con el envío normal — la propia
    // /restablecer-contrasena vuelve a comprobar `activo` antes de permitir
    // fijar la contraseña, así que no depende solo de este paso.
    let bloqueado = false
    try {
      const respuesta = await fetch('/api/auth/comprobar-acceso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      ;({ bloqueado } = await respuesta.json())
    } catch {
      bloqueado = false
    }

    try {
      if (!bloqueado) {
        await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/restablecer-contrasena`,
        })
      }
    } finally {
      setEnviando(false)
      setEnviado(true)
    }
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

        <div className="bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6">
          <h2 className="font-display uppercase text-lg font-semibold tracking-wide text-[var(--tinta)] mb-1">
            Recuperar contraseña
          </h2>

          {enviado ? (
            <p className="text-sm text-gray-600 mt-4">
              Si ese email está registrado, te hemos enviado un enlace para
              crear una nueva contraseña. Revisa también la carpeta de spam.
            </p>
          ) : (
            <form onSubmit={solicitarEnlace}>
              <p className="text-sm text-gray-500 mb-6">
                Escribe tu email y te enviaremos un enlace para restablecerla.
              </p>

              <label className="block text-sm text-gray-600 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 mb-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--verde)] focus:border-transparent"
                placeholder="nombre@club.com"
              />

              <button
                type="submit"
                disabled={enviando}
                className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-2.5 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
              >
                {enviando ? 'Enviando…' : 'Enviar enlace'}
              </button>
            </form>
          )}

          <a href="/login" className="block text-center text-xs text-gray-500 mt-4 hover:underline">
            Volver al login
          </a>
        </div>
      </div>
    </div>
  )
}
