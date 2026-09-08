import { redirect } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export default async function PaginaInicio() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const perfil = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ rol: string }>('select rol from perfiles where id = $1', [usuarioId])
    return rows[0] ?? null
  }, usuarioId)

  if (perfil?.rol === 'admin') {
    redirect('/admin')
  }

  // De momento, si no es admin, lo mandamos a una ruta pendiente de construir
  redirect('/entrenador')
}
