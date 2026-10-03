import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import {
  registrarRespuestaAsistenciaDeportista,
  type EstadoAsistenciaDeportista,
  type ObjetivoAsistencia,
} from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'

const ESTADOS_VALIDOS: EstadoAsistenciaDeportista[] = ['pendiente', 'confirmado', 'rechazado']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Confirmación de asistencia desde la tarjeta/modal "Próximo entrenamiento"
// (issue #435) — envuelve `registrarRespuestaAsistenciaDeportista` (issue
// #432, hasta ahora sin interfaz) en una ruta propia porque el modal es
// cliente y esa función usa `pg` directo, no PostgREST.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { eventoId, horarioPlanificadoId, fecha, estado, motivo, deportistaId } = await peticion.json()

  if (!ESTADOS_VALIDOS.includes(estado)) {
    return NextResponse.json({ error: 'estado es obligatorio' }, { status: 400 })
  }

  // Feature #580: el tutor responde por un hijo (`deportistaId` = personas.id).
  // Sin él, el llamante responde por sí mismo, como hasta ahora.
  if (deportistaId !== undefined && deportistaId !== null && (typeof deportistaId !== 'string' || !UUID.test(deportistaId))) {
    return NextResponse.json({ error: 'deportistaId no es válido' }, { status: 400 })
  }

  // Issue #540: además de un eventoId ya materializado, se acepta
  // horarioPlanificadoId+fecha para una ocurrencia futura de un horario
  // recurrente todavía sin fila en eventos — se materializa antes de
  // escribir (misma transacción, dentro de registrarRespuestaAsistenciaDeportista).
  let objetivo: ObjetivoAsistencia
  if (eventoId) {
    objetivo = { eventoId }
  } else if (horarioPlanificadoId && fecha) {
    objetivo = { horarioPlanificadoId, fecha }
  } else {
    return NextResponse.json({ error: 'eventoId, o horarioPlanificadoId y fecha, son obligatorios' }, { status: 400 })
  }

  const resultado = await registrarRespuestaAsistenciaDeportista(
    usuarioId,
    objetivo,
    estado,
    motivo?.trim() || null,
    deportistaId ?? null
  )

  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: 403 })
  }

  return NextResponse.json({ ok: true, respuesta: resultado.respuesta })
}
