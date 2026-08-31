import { redirect } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'

export default async function PaginaInicio() {
  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('rol')
    .eq('id', user!.id)
    .single()

  if (perfil?.rol === 'admin') {
    redirect('/admin')
  }

  // De momento, si no es admin, lo mandamos a una ruta pendiente de construir
  redirect('/entrenador')
}
