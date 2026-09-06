'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cerrarSesion } from '@/lib/actions/auth'

export default function BotonCerrarSesion() {
  const [saliendo, setSaliendo] = useState(false)
  const router = useRouter()

  async function salir() {
    setSaliendo(true)
    await cerrarSesion()
    router.push('/login')
    router.refresh()
  }

  return (
    <button
      onClick={salir}
      disabled={saliendo}
      className="text-xs md:text-sm font-medium text-white border border-white/40 bg-white/10 rounded-full px-3 py-1.5 hover:bg-white/20 transition-colors disabled:opacity-60"
    >
      {saliendo ? 'Saliendo…' : 'Cerrar sesión'}
    </button>
  )
}
