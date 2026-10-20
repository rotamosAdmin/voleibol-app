'use client'

import { useState } from 'react'
import { cambiarContrasenaInicial } from '@/lib/actions/auth'
import { validarContrasenaNueva } from '@/lib/auth/validarContrasena'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { navegarConCargaCompleta } from '@/lib/navegacionCompleta'

export default function FormularioCambiarContrasenaInicial() {
  const [contrasena, setContrasena] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(evento: React.FormEvent) {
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

    const resultado = await cambiarContrasenaInicial(contrasena)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    // Carga completa, no router.push('/'): ver navegarConCargaCompleta().
    navegarConCargaCompleta('/')
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      <FormField label="Contraseña nueva" htmlFor="cambio-contrasena">
        <input
          id="cambio-contrasena"
          type="password"
          required
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          placeholder="••••••••"
        />
      </FormField>

      <FormField label="Repite la contraseña" htmlFor="cambio-confirmar">
        <input
          id="cambio-confirmar"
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
