import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'

export async function POST(peticion: Request) {
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { incidenciaId } = await peticion.json()

  if (!incidenciaId) {
    return NextResponse.json({ error: 'Falta incidenciaId' }, { status: 400 })
  }

  const resultado = await notificarConflictoResuelto(incidenciaId)

  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status })
  }

  return NextResponse.json({ ok: true, aviso: resultado.aviso })
}
