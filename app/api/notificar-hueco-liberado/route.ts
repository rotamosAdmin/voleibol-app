import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarHuecoLiberado } from '@/lib/notificarIncidencia'

export async function POST(peticion: Request) {
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { equipoNombre, pabellonNombre, canchaNombre, fechaHora, duracionMinutos, motivo } = await peticion.json()

  if (!equipoNombre || !fechaHora) {
    return NextResponse.json({ error: 'Faltan datos del entrenamiento cancelado' }, { status: 400 })
  }

  const resultado = await notificarHuecoLiberado({
    equipoNombre,
    pabellonNombre: pabellonNombre ?? null,
    canchaNombre: canchaNombre ?? null,
    fechaHora,
    duracionMinutos: duracionMinutos ?? null,
    motivo: motivo ?? null,
    canceladoPorId: user.id,
  })

  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status })
  }

  return NextResponse.json({ ok: true, aviso: resultado.aviso })
}
