import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

// La llama /login justo después de detectar perfiles.activo = false en el
// propio perfil (sesión todavía abierta en ese momento) y ANTES de cerrar
// sesión — necesita las cookies de la sesión recién creada para saber quién
// es. El insert en sí lo hace con la service role key (mismo mecanismo que
// /api/auth/comprobar-acceso) porque historial_intentos_acceso_bloqueado no
// tiene policy de INSERT para el cliente (issue #8).
export async function POST() {
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('email, activo')
    .eq('id', user.id)
    .single()

  // Comprobación defensiva: no confiamos ciegamente en que el cliente solo
  // llame aquí cuando de verdad está inactivo.
  if (!perfil || perfil.activo) {
    return NextResponse.json({ ok: false })
  }

  const supabaseAdmin = crearClienteSupabaseAdmin()

  await supabaseAdmin.from('historial_intentos_acceso_bloqueado').insert({
    email: perfil.email,
    perfil_id: user.id,
    tipo: 'login',
  })

  return NextResponse.json({ ok: true })
}
