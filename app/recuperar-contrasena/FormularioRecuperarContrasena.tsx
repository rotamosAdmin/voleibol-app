'use client'

import { useState } from 'react'
import { solicitarRecuperacion } from '@/lib/actions/auth'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function FormularioRecuperarContrasena() {
  // Email o nombre de usuario, igual que el login (feature #646).
  const [identificador, setIdentificador] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)

  async function solicitarEnlace(evento: React.FormEvent) {
    evento.preventDefault()
    if (!identificador.trim()) return

    setEnviando(true)

    try {
      await solicitarRecuperacion(identificador.trim())
    } catch {
      // No debe dejar el botón colgado ni cambiar el mensaje de éxito
      // genérico (issue #8) si la propia llamada a la Server Action falla.
    } finally {
      setEnviando(false)
      setEnviado(true)
    }
  }

  return (
    <>
      {enviado ? (
        <p className="text-sm font-body text-text-secondary">
          Si la cuenta existe, hemos enviado un enlace para crear una nueva
          contraseña a su email (o al de sus tutores). Revisa también la
          carpeta de spam. Si la cuenta no tiene email, el club se pondrá en
          contacto contigo.
        </p>
      ) : (
        <form onSubmit={solicitarEnlace} className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary -mt-2">
            Escribe tu email o tu nombre de usuario y te enviaremos un enlace para restablecerla.
          </p>

          <FormField label="Correo electrónico o nombre de usuario" htmlFor="recuperar-email">
            <input
              id="recuperar-email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              required
              value={identificador}
              onChange={(e) => setIdentificador(e.target.value)}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              placeholder="tu@correo.com"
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
    </>
  )
}
