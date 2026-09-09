'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { iniciarSesion } from '@/lib/actions/auth'
import AuthLayout from '@/layout/AuthLayout'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function PaginaLogin() {
  const [email, setEmail] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const router = useRouter()

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setCargando(true)

    const resultado = await iniciarSesion(email, contrasena)

    setCargando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.push('/')
    router.refresh()
  }

  return (
    <AuthLayout titulo="Iniciar sesión">
      <form onSubmit={entrar} className="flex flex-col gap-4">
        <FormField label="Email" htmlFor="login-email">
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            placeholder="nombre@club.com"
          />
        </FormField>

        <FormField label="Contraseña" htmlFor="login-contrasena">
          <input
            id="login-contrasena"
            type="password"
            required
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            placeholder="••••••••"
          />
        </FormField>

        {error && <p className="text-sm font-body text-danger">{error}</p>}

        <PrimaryButton type="submit" disabled={cargando} className="w-full">
          {cargando ? 'Entrando…' : 'Entrar'}
        </PrimaryButton>

        <a href="/recuperar-contrasena" className="block text-center text-sm text-club hover:underline">
          ¿Has olvidado tu contraseña?
        </a>
      </form>
    </AuthLayout>
  )
}
