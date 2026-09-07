import { redirect } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'

export default async function PaginaInicio() {
  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const perfil = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ rol: string }>('select rol from perfiles where id = $1', [user.id])
    return rows[0] ?? null
  }, user.id)

  if (perfil?.rol === 'admin') {
    redirect('/admin')
  }

  // De momento, si no es admin, lo mandamos a una ruta pendiente de construir
  redirect('/entrenador')
}
