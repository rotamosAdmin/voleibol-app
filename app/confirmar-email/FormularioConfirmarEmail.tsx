'use client'

import { useState } from 'react'
import Link from 'next/link'
import { confirmarEmailDesdeEnlace } from '@/lib/actions/auth'
import PrimaryButton from '@/components/ui/PrimaryButton'

export default function FormularioConfirmarEmail({ token }: { token: string }) {
  const [estado, setEstado] = useState<'pendiente' | 'confirmando' | 'confirmado'>('pendiente')
  const [error, setError] = useState<string | null>(null)

  async function confirmar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setEstado('confirmando')
    const resultado = await confirmarEmailDesdeEnlace(token)
    if (resultado.ok) {
      setEstado('confirmado')
    } else {
      setError(resultado.error)
      setEstado('pendiente')
    }
  }

  if (estado === 'confirmado') {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm font-body text-success">
          Correo confirmado. A partir de ahora es el de tu cuenta.
        </p>
        <Link href="/" className="text-sm font-body font-medium text-club hover:underline">
          Ir a la aplicación
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={confirmar} className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm font-body text-danger">
          {error}
        </p>
      )}
      <PrimaryButton type="submit" disabled={estado === 'confirmando'} className="w-full">
        {estado === 'confirmando' ? 'Confirmando…' : 'Confirmar correo'}
      </PrimaryButton>
    </form>
  )
}
