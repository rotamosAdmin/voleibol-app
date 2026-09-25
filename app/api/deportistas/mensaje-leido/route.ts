import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { marcarMensajeEntrenadorLeido } from '@/lib/deportista/marcarMensajeEntrenadorLeido'

// Marca como leído el mensaje del entrenador mostrado en la tarjeta del
// dashboard (issue #440) — misma razón que /api/deportistas/asistencia
// (issue #435): la tarjeta es cliente y la función usa `pg` directo, no
// PostgREST.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { mensajeId } = await peticion.json()

  if (!mensajeId) {
    return NextResponse.json({ error: 'mensajeId es obligatorio' }, { status: 400 })
  }

  await marcarMensajeEntrenadorLeido(usuarioId, mensajeId)

  return NextResponse.json({ ok: true })
}
