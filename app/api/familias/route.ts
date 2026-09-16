import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre o email. Usa otros distintos.'
const ERROR_SIN_HIJOS = 'Selecciona al menos un jugador para vincular a la familia.'
const ERROR_JUGADOR_INVALIDO = 'Uno de los jugadores seleccionados ya no es válido.'

// Alta de tutor con cuenta propia (issue #251, Fase 1 del análisis #239;
// modelo de familia como unidad desde la issue #302) — mismo patrón que
// POST /api/jugadores (persona + usuario + persona_roles + enviarInvitacion),
// añadiendo una fila en familias, el vínculo del tutor como su contacto
// principal (familia_tutores) y el vínculo con uno o varios jugadores ya
// existentes (familiares_jugador, colgado de la familia, no del tutor).
// Alimenta app/familia (vista mínima de hijos vinculados).
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, email, jugadorIds } = await peticion.json()

  if (!nombre?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  if (!Array.isArray(jugadorIds) || jugadorIds.length === 0) {
    return NextResponse.json({ error: ERROR_SIN_HIJOS }, { status: 400 })
  }

  const nombreTrim = nombre.trim()
  const emailTrim = email.trim()

  try {
    const resultado = await conTransaccion(async (client) => {
      const { rows: filasAdmin } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      const esAdmin = !!filasAdmin[0]?.es_admin
      if (!esAdmin) return { esAdmin, error: null, nuevoUsuarioId: null }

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

      const { rows: jugadoresValidos } = await client.query<{ id: string }>(
        `select p.id
           from personas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'jugador'
          where p.id = any($1::uuid[])`,
        [jugadorIds]
      )
      if (jugadoresValidos.length !== new Set(jugadorIds).size) {
        return { esAdmin, error: ERROR_JUGADOR_INVALIDO, nuevoUsuarioId: null }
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

      const { rows: familiaRows } = await client.query<{ id: string }>(
        'insert into familias (club_id) values (club_unico_id()) returning id'
      )
      const familiaId = familiaRows[0].id

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)',
        [familiaId, personaId]
      )

      for (const jugadorId of jugadorIds) {
        await client.query(
          'insert into familiares_jugador (familia_id, persona_jugador_id) values ($1, $2)',
          [familiaId, jugadorId]
        )
      }

      return { esAdmin, error: null, nuevoUsuarioId: usuarioRows[0].id }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'Solo un administrador puede invitar' }, { status: 403 })
    }

    if (resultado.error || !resultado.nuevoUsuarioId) {
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido invitar' }, { status: 400 })
    }

    await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim, nombreTrim, 'tutor')

    return NextResponse.json({ ok: true })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar familia:', error)
    return NextResponse.json(
      { error: 'No se ha podido invitar: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
