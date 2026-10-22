'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { restablecerContrasena } from '@/lib/actions/auth'
import { validarContrasenaNueva } from '@/lib/auth/validarContrasena'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function FormularioRestablecerContrasena({ token }: { token: string }) {
  const [contrasena, setContrasena] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function guardarContrasena(evento: React.FormEvent) {
    evento.preventDefault()

    const errorContrasena = validarContrasenaNueva(contrasena)
    if (errorContrasena) {
      setError(errorContrasena)
      return
    }
    if (contrasena !== confirmar) {
      setError('Las dos contraseñas no coinciden.')
      return
    }

    setError(null)
    setGuardando(true)

    const resultado = await restablecerContrasena(token, contrasena)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.push('/')
    // refresh-cliente: tras una acción de sesión va con `router.push`: la acción no puede recargar la página de destino
    router.refresh()
  }

  return (
    <form onSubmit={guardarContrasena} className="flex flex-col gap-4">
      <FormField label="Nueva contraseña" htmlFor="restablecer-contrasena">
        <input
          id="restablecer-contrasena"
          type="password"
          required
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          placeholder="••••••••"
        />
      </FormField>

      <FormField label="Repite la contraseña" htmlFor="restablecer-confirmar">
        <input
          id="restablecer-confirmar"
          type="password"
          required
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          placeholder="••••••••"
        />
      </FormField>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando} className="w-full">
        {guardando ? 'Guardando…' : 'Guardar contraseña y entrar'}
      </PrimaryButton>
    </form>
  )
}
