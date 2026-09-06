import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { conTransaccion } from '@/lib/db/conTransaccion'

export async function POST(peticion: Request) {
  // 1. Comprobar que quien llama está autenticado
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  // 2. Leer los datos del nuevo entrenador
  const { nombre, email } = await peticion.json()

  if (!nombre?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  // 3. Comprobar en la misma transacción que quien llama es admin y que no
  //    exista ya alguien con ese mismo nombre (evitamos así el error
  //    genérico de Supabase si el trigger interno choca con la restricción
  //    de unicidad al crear el perfil)
  const { esAdmin, existente } = await conTransaccion(async (client) => {
    const { rows: filasAdmin } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    const esAdmin = !!filasAdmin[0]?.es_admin
    if (!esAdmin) return { esAdmin, existente: false }

    const { rows } = await client.query('select id from perfiles where nombre ilike $1 limit 1', [nombre.trim()])
    return { esAdmin, existente: rows.length > 0 }
  }, user.id)

  if (!esAdmin) {
    return NextResponse.json({ error: 'Solo un administrador puede invitar entrenadores' }, { status: 403 })
  }

  if (existente) {
    return NextResponse.json({ error: 'Ya existe una persona con ese nombre. Usa uno distinto.' }, { status: 400 })
  }

  // 4. Invitar al usuario (Supabase le envía un email para que ponga su contraseña)
  const supabaseAdmin = crearClienteSupabaseAdmin()
  const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email.trim(), {
    data: { nombre: nombre.trim() },
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}
