import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

export async function POST(peticion: Request) {
  // 1. Comprobar que quien llama está autenticado y es admin
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('rol')
    .eq('id', user.id)
    .single()

  if (perfil?.rol !== 'admin') {
    return NextResponse.json({ error: 'Solo un administrador puede invitar entrenadores' }, { status: 403 })
  }

  // 2. Leer los datos del nuevo entrenador
  const { nombre, email } = await peticion.json()

  if (!nombre?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  // 3. Comprobar que no exista ya alguien con ese mismo nombre
  //    (evitamos así el error genérico de Supabase si el trigger interno
  //    choca con la restricción de unicidad al crear el perfil)
  const supabaseAdmin = crearClienteSupabaseAdmin()

  const { data: existente } = await supabaseAdmin
    .from('perfiles')
    .select('id')
    .ilike('nombre', nombre.trim())
    .maybeSingle()

  if (existente) {
    return NextResponse.json({ error: 'Ya existe una persona con ese nombre. Usa uno distinto.' }, { status: 400 })
  }

  // 4. Invitar al usuario (Supabase le envía un email para que ponga su contraseña)
  const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email.trim(), {
    data: { nombre: nombre.trim() },
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}
