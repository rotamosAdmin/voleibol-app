import { redirect } from 'next/navigation'
import Link from 'next/link'
import AppLayout from '@/layout/AppLayout'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'
import BotonCerrarSesionAdmin from './BotonCerrarSesionAdmin'

const ENLACES = [
  { href: '/admin', etiqueta: 'Resumen' },
  { href: '/admin/equipos', etiqueta: 'Equipos' },
  { href: '/admin/pabellones', etiqueta: 'Pabellones y canchas' },
  { href: '/admin/cuadrante', etiqueta: 'Cuadrante' },
  { href: '/admin/entrenadores', etiqueta: 'Entrenadores' },
  { href: '/admin/jugadores', etiqueta: 'Jugadores' },
  { href: '/admin/familias', etiqueta: 'Familias' },
  { href: '/admin/reasignaciones', etiqueta: 'Reasignaciones' },
  { href: '/admin/estadisticas', etiqueta: 'Estadísticas' },
  { href: '/admin/incidencias', etiqueta: 'Incidencias' },
]

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (!tieneRol(identidad, 'admin')) redirect('/')

  return (
    <AppLayout
      nombreClub={club.nombre}
      acciones={<BotonCerrarSesionAdmin />}
      sidebar={
        <ul className="space-y-1">
          {ENLACES.map((enlace) => (
            <li key={enlace.href}>
              <Link
                href={enlace.href}
                className="block rounded-lg px-3 py-2 text-sm font-body text-ink hover:bg-marfil"
              >
                {enlace.etiqueta}
              </Link>
            </li>
          ))}
        </ul>
      }
    >
      {children}
    </AppLayout>
  )
}
