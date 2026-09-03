import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarCambioEntrenadorSesion } from '@/lib/notificarIncidencia'

export async function POST(peticion: Request) {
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
    return NextResponse.json({ error: 'Solo un administrador puede disparar este aviso' }, { status: 403 })
  }

  const { entrenadorAnteriorId, entrenadorNuevoNombre, equipoNombre, pabellonNombre, canchaNombre, fechaHora } = await peticion.json()

  if (!entrenadorAnteriorId || !entrenadorNuevoNombre || !equipoNombre || !fechaHora) {
    return NextResponse.json({ error: 'Faltan datos del cambio de entrenador' }, { status: 400 })
  }

  const resultado = await notificarCambioEntrenadorSesion({
    entrenadorAnteriorId,
    entrenadorNuevoNombre,
    equipoNombre,
    pabellonNombre: pabellonNombre ?? null,
    canchaNombre: canchaNombre ?? null,
    fechaHora,
  })

  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status })
  }

  return NextResponse.json({ ok: true, aviso: resultado.aviso })
}
