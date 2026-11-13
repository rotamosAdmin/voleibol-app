'use client'

import { useState } from 'react'
import Link from 'next/link'
import { aprobarCambioEmailDesdeEnlace, confirmarEmailDesdeEnlace } from '@/lib/actions/auth'
import PrimaryButton from '@/components/ui/PrimaryButton'

const PASOS = {
  aprobar: {
    accion: aprobarCambioEmailDesdeEnlace,
    boton: 'Aprobar el cambio',
    enCurso: 'Aprobando…',
    hecho: 'Cambio aprobado. Si la dirección nueva se puede usar, le llegará un enlace para confirmarla: el correo no cambiará hasta que se abra.',
  },
  confirmar: {
    accion: confirmarEmailDesdeEnlace,
    boton: 'Confirmar correo',
    enCurso: 'Confirmando…',
    hecho: 'Correo confirmado. A partir de ahora es el de tu cuenta.',
  },
} as const

/**
 * Botón de los dos enlaces de un cambio de email (features #675 y #1084):
 * `/aprobar-cambio-email` (lo aprueba el buzón de quien lo pidió) y
 * `/confirmar-email` (lo confirma la dirección nueva). Con un botón, no al
 * abrir la página, para que los escáneres de enlaces no gasten el token.
 */
export default function FormularioConfirmarEmail({ token, paso = 'confirmar' }: { token: string; paso?: keyof typeof PASOS }) {
  const textos = PASOS[paso]
  const [estado, setEstado] = useState<'pendiente' | 'enviando' | 'hecho'>('pendiente')
  const [error, setError] = useState<string | null>(null)

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setEstado('enviando')
    const resultado = await textos.accion(token)
    if (resultado.ok) {
      setEstado('hecho')
    } else {
      setError(resultado.error)
      setEstado('pendiente')
    }
  }

  if (estado === 'hecho') {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm font-body text-success">
          {textos.hecho}
        </p>
        <Link href="/" className="text-sm font-body font-medium text-club hover:underline">
          Ir a la aplicación
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm font-body text-danger">
          {error}
        </p>
      )}
      <PrimaryButton type="submit" disabled={estado === 'enviando'} className="w-full">
        {estado === 'enviando' ? textos.enCurso : textos.boton}
      </PrimaryButton>
    </form>
  )
}
