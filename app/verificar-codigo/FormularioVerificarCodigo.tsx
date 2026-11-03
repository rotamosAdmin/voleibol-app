'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cancelarSegundoFactor, verificarSegundoFactor } from '@/lib/actions/auth'
import PrimaryButton from '@/components/ui/PrimaryButton'
import CampoCodigoSegundoFactor from '@/components/cuenta/CampoCodigoSegundoFactor'

export default function FormularioVerificarCodigo() {
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const router = useRouter()

  async function verificar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setCargando(true)

    const resultado = await verificarSegundoFactor(codigo)

    setCargando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.push('/')
    // refresh-cliente: tras una acción de sesión va con `router.push`: la acción no puede recargar la página de destino
    router.refresh()
  }

  async function volver() {
    await cancelarSegundoFactor()
    router.push('/login')
  }

  return (
    <form onSubmit={verificar} className="flex flex-col gap-4">
      <CampoCodigoSegundoFactor id="verificar-codigo" valor={codigo} onCambio={setCodigo} admiteRecuperacion />

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={cargando} className="w-full">
        {cargando ? 'Comprobando…' : 'Entrar'}
      </PrimaryButton>

      <button type="button" onClick={volver} className="text-sm text-club hover:underline">
        Volver al inicio de sesión
      </button>
    </form>
  )
}
