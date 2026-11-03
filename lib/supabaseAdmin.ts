import 'server-only'
import { createClient } from '@supabase/supabase-js'

// ATENCIÓN: este cliente usa la "service role key", que se salta todas las
// reglas de seguridad (RLS). Nunca se debe importar desde un componente
// 'use client' ni exponerse al navegador — solo se usa dentro de rutas API
// (archivos route.ts que corren en el servidor). `server-only` hace fallar la
// compilación si un componente cliente lo importa (techdebt #1043).
export function crearClienteSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
