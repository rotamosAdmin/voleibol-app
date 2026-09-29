'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { iniciarSesion } from '@/lib/actions/auth'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

const ERRORES_GOOGLE: Record<string, string> = {
  google: 'No se ha podido completar el inicio de sesión con Google. Inténtalo de nuevo.',
  google_sin_cuenta: 'No hay ninguna cuenta con ese email de Google. Pide a un administrador que te dé de alta.',
}

export default function FormularioLogin() {
  const [identificador, setIdentificador] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [mostrarContrasena, setMostrarContrasena] = useState(false)
  const [recordarme, setRecordarme] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const errorGoogle = ERRORES_GOOGLE[searchParams.get('error') ?? '']

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setCargando(true)

    const resultado = await iniciarSesion(identificador, contrasena, recordarme)

    setCargando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.push('/')
    router.refresh()
  }

  return (
    <form onSubmit={entrar} className="flex flex-col gap-4">
      <FormField label="Correo electrónico o nombre de usuario" htmlFor="login-identificador">
        <input
          id="login-identificador"
          required
          value={identificador}
          onChange={(e) => setIdentificador(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          placeholder="tu@correo.com"
        />
      </FormField>

      <FormField label="Contraseña" htmlFor="login-contrasena">
        <div className="relative">
          <input
            id="login-contrasena"
            type={mostrarContrasena ? 'text' : 'password'}
            required
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            className="h-11 w-full rounded-lg border border-line px-3 pr-10 text-sm font-body focus:border-club focus:outline-none"
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setMostrarContrasena((actual) => !actual)}
            aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-text-secondary hover:text-ink"
          >
            {mostrarContrasena ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      </FormField>

      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-body text-ink">
          <input
            type="checkbox"
            checked={recordarme}
            onChange={(e) => setRecordarme(e.target.checked)}
            className="rounded border-line"
          />
          Recordarme
        </label>
        <a href="/recuperar-contrasena" className="text-sm text-club hover:underline">
          ¿Has olvidado tu contraseña?
        </a>
      </div>

      {(error || errorGoogle) && <p className="text-sm font-body text-danger">{error ?? errorGoogle}</p>}

      <PrimaryButton type="submit" disabled={cargando} className="w-full">
        {cargando ? 'Entrando…' : 'Entrar'}
      </PrimaryButton>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-line" />
        <span className="text-xs font-body text-text-secondary">o continuar con</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      <a
        href="/api/auth/google"
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium font-body text-ink hover:bg-marfil"
      >
        <IconoGoogle />
        Google
      </a>
    </form>
  )
}

function IconoGoogle() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.81.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.17.28-1.7V4.97H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.03l2.99-2.33Z" />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.97l2.99 2.33C4.66 5.17 6.65 3.58 9 3.58Z"
      />
    </svg>
  )
}
