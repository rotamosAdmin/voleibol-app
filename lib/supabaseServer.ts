import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function crearClienteSupabaseServidor() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Llamado desde un Server Component (no una Server Action ni un
            // Route Handler) al intentar refrescar una sesión de Supabase
            // Auth caducada — Next.js prohíbe escribir cookies ahí. Desde
            // que proxy.ts dejó de refrescar la sesión de Supabase (sub-issue
            // 120.2, issue #178), nada más lo hace por este cliente, así que
            // no hay ningún refresco real que perder al ignorarlo: los
            // pocos usos que quedan de este cliente (RPCs de lectura sin
            // migrar, docs/ARCHITECTURE.md) no dependen de un access token
            // vigente.
          }
        },
      },
    }
  )
}
