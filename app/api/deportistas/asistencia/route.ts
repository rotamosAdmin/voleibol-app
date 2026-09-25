import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { registrarRespuestaAsistenciaDeportista, type EstadoAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'

const ESTADOS_VALIDOS: EstadoAsistenciaDeportista[] = ['pendiente', 'confirmado', 'rechazado']

// Confirmación de asistencia desde la tarjeta/modal "Próximo entrenamiento"
// (issue #435) — envuelve `registrarRespuestaAsistenciaDeportista` (issue
// #432, hasta ahora sin interfaz) en una ruta propia porque el modal es
// cliente y esa función usa `pg` directo, no PostgREST.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { eventoId, estado, motivo } = await peticion.json()

  if (!eventoId || !ESTADOS_VALIDOS.includes(estado)) {
    return NextResponse.json({ error: 'eventoId y estado son obligatorios' }, { status: 400 })
  }

  const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, estado, motivo?.trim() || null)

  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: 403 })
  }

  return NextResponse.json({ ok: true, respuesta: resultado.respuesta })
}
