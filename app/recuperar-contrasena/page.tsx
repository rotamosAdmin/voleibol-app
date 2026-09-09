'use client'

import { useState } from 'react'
import { solicitarRecuperacion } from '@/lib/actions/auth'
import AuthLayout from '@/layout/AuthLayout'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function PaginaRecuperarContrasena() {
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)

  async function solicitarEnlace(evento: React.FormEvent) {
    evento.preventDefault()
    if (!email.trim()) return

    setEnviando(true)

    try {
      await solicitarRecuperacion(email.trim())
    } catch {
      // No debe dejar el botón colgado ni cambiar el mensaje de éxito
      // genérico (issue #8) si la propia llamada a la Server Action falla.
    } finally {
      setEnviando(false)
      setEnviado(true)
    }
  }

  return (
    <AuthLayout titulo="Recuperar contraseña">
      {enviado ? (
        <p className="text-sm font-body text-text-secondary">
          Si ese email está registrado, te hemos enviado un enlace para
          crear una nueva contraseña. Revisa también la carpeta de spam.
        </p>
      ) : (
        <form onSubmit={solicitarEnlace} className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary -mt-2">
            Escribe tu email y te enviaremos un enlace para restablecerla.
          </p>

          <FormField label="Email" htmlFor="recuperar-email">
            <input
              id="recuperar-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              placeholder="nombre@club.com"
            />
          </FormField>

          <PrimaryButton type="submit" disabled={enviando} className="w-full">
            {enviando ? 'Enviando…' : 'Enviar enlace'}
          </PrimaryButton>
        </form>
      )}

      <a href="/login" className="block text-center text-sm text-club hover:underline">
        Volver al login
      </a>
    </AuthLayout>
  )
}
