import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre o email. Usa otros distintos.'
const ERROR_FAMILIA_INEXISTENTE = 'Esa familia ya no existe.'

/**
 * Añade un segundo (o sucesivo) tutor a una familia ya existente (issue
 * #303) — mismo mecanismo de invitación que `POST /api/familias` (persona +
 * usuario + persona_roles 'tutor' + enviarInvitacion), pero sin crear una
 * familia nueva ni vincular jugadores: solo la fila en `familia_tutores`,
 * siempre con `es_contacto_principal = false` (quien ya lo sea no cambia;
 * marcar a otro como principal es una acción aparte, ver `marcarContactoPrincipal`).
 */
export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: familiaId } = await params
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, email } = await peticion.json()

  if (!nombre?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  const nombreTrim = nombre.trim()
  const emailTrim = email.trim()

  try {
    const resultado = await conTransaccion(async (client) => {
      const { rows: filasAdmin } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      const esAdmin = !!filasAdmin[0]?.es_admin
      if (!esAdmin) return { esAdmin, error: null, nuevoUsuarioId: null }

      const { rows: familiaRows } = await client.query('select 1 from familias where id = $1', [familiaId])
      if (familiaRows.length === 0) {
        return { esAdmin, error: ERROR_FAMILIA_INEXISTENTE, nuevoUsuarioId: null }
      }

      const { rows: existentes } = await client.query(
        `select 1 from personas where nombre ilike $1
         union all
         select 1 from usuarios where email ilike $2
         limit 1`,
        [nombreTrim, emailTrim]
      )
      if (existentes.length > 0) {
        return { esAdmin, error: ERROR_DUPLICADO, nuevoUsuarioId: null }
      }

      const { rows: personaRows } = await client.query<{ id: string }>(
        'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
        [nombreTrim]
      )
      const personaId = personaRows[0].id

      const { rows: usuarioRows } = await client.query<{ id: string }>(
        'insert into usuarios (persona_id, email) values ($1, $2) returning id',
        [personaId, emailTrim]
      )

      await client.query(
        "insert into persona_roles (persona_id, rol, club_id) values ($1, 'tutor', club_unico_id())",
        [personaId]
      )

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, false)',
        [familiaId, personaId]
      )

      return { esAdmin, error: null, nuevoUsuarioId: usuarioRows[0].id }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'Solo un administrador puede invitar' }, { status: 403 })
    }

    if (resultado.error || !resultado.nuevoUsuarioId) {
      const status = resultado.error === ERROR_FAMILIA_INEXISTENTE ? 404 : 400
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido invitar' }, { status })
    }

    await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim, nombreTrim, 'tutor')

    return NextResponse.json({ ok: true })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar tutor:', error)
    return NextResponse.json(
      { error: 'No se ha podido invitar: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
