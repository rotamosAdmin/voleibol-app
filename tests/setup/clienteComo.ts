import { createClient } from '@supabase/supabase-js'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from './config'
import { USUARIOS_PRUEBA } from './seedUsuarios'

export async function clienteComo(usuario: keyof typeof USUARIOS_PRUEBA) {
  const cliente = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
  const { email, password } = USUARIOS_PRUEBA[usuario]
  const { error } = await cliente.auth.signInWithPassword({ email, password })
  if (error) throw error
  return cliente
}