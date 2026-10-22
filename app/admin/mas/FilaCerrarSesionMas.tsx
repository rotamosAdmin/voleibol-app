'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { cerrarSesion } from '@/lib/actions/auth'

/**
 * Fila "Cerrar sesión" de /admin/mas (issue #321) — mismo `cerrarSesion` que
 * el menú del avatar de la cabecera (`MenuUsuario`, feature #723), con la
 * fila visual de esta pantalla. Sin `ChevronRight`: no entra en una pantalla, ejecuta
 * la acción directamente (regla de iconografía de CLAUDE.md).
 */
export default function FilaCerrarSesionMas() {
  const [saliendo, setSaliendo] = useState(false)
  const router = useRouter()

  async function salir() {
    setSaliendo(true)
    await cerrarSesion()
    router.push('/login')
    // refresh-cliente: tras una acción de sesión va con `router.push`: la acción no puede recargar la página de destino
    router.refresh()
  }

  return (
    <button
      type="button"
      onClick={salir}
      disabled={saliendo}
      className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:bg-marfil disabled:opacity-60"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club">
        <LogOut size={20} strokeWidth={1.75} />
      </span>
      <span className="font-body text-sm font-semibold text-ink">{saliendo ? 'Saliendo…' : 'Cerrar sesión'}</span>
    </button>
  )
}
