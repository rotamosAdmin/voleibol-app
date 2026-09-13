import { redirect } from 'next/navigation'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from './BotonCerrarSesion'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerClubActual } from '@/lib/club'

const TABS = [
  { href: '/entrenador', label: 'Inicio' },
  { href: '/entrenador/cuadrante', label: 'Cuadrante' },
  { href: '/entrenador/puntual', label: 'Entrenamiento puntual' },
  { href: '/entrenador/incidencia/nueva', label: 'Incidencia general' },
]

export default async function LayoutEntrenador({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()

  let nombre: string | null = null
  if (usuarioId) {
    const perfil = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ nombre: string; email: string; rol: string }>(
        'select nombre, email, rol from perfiles where id = $1',
        [usuarioId]
      )
      return rows[0] ?? null
    }, usuarioId)

    if (perfil?.rol === 'admin') redirect('/admin')

    nombre = perfil?.nombre ?? perfil?.email ?? null
  }

  return (
    <AppLayout nombreClub={club.nombre} nombre={nombre ?? undefined} acciones={<BotonCerrarSesion />} tabs={TABS}>
      {children}
    </AppLayout>
  )
}
