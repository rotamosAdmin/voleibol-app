'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Compass } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { registrarPaginaHuerfana } from '@/lib/operaciones/registrarPaginaHuerfana'

/**
 * Cuerpo de app/not-found.tsx (issue #310) — componente cliente porque
 * necesita usePathname() (not-found.tsx no recibe la ruta como prop) y un
 * botón que navegue. Registra la alerta una sola vez por montaje, no en
 * cada re-render; el error se ignora (fire-and-forget, mismo criterio que
 * crearSolicitud(): quien visita una ruta rota no tiene ninguna pantalla de
 * seguimiento propia).
 */
export default function PaginaNoEncontrada() {
  const pathname = usePathname()
  const router = useRouter()
  const registradaRef = useRef(false)

  useEffect(() => {
    if (registradaRef.current) return
    registradaRef.current = true
    registrarPaginaHuerfana(pathname).catch(() => {})
  }, [pathname])

  return (
    <EmptyState
      icono={<Compass size={48} className="text-club" aria-hidden="true" />}
      titulo="Página no encontrada"
      descripcion="La página que buscas no existe o se ha movido."
      primario={{ label: 'Volver al inicio', onClick: () => router.push('/') }}
    />
  )
}
