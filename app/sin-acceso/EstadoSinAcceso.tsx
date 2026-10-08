'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldOff, LogOut } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { cerrarSesion } from '@/lib/actions/auth'

export default function EstadoSinAcceso() {
  const [saliendo, setSaliendo] = useState(false)
  const router = useRouter()

  async function salir() {
    if (saliendo) return
    setSaliendo(true)
    await cerrarSesion()
    router.push('/login')
    router.refresh()
  }

  return (
    <EmptyState
      icono={<ShieldOff size={48} className="text-club" />}
      titulo="Sin acceso"
      descripcion="Tu cuenta todavía no tiene ninguna área de la aplicación asignada. Si crees que es un error, contacta con el club."
      primario={{ label: saliendo ? 'Saliendo…' : 'Cerrar sesión', icono: <LogOut size={16} />, onClick: salir }}
    />
  )
}
