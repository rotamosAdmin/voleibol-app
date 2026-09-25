import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarEsAdmin } from '@/lib/db/comprobarEsAdmin'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre o email. Usa otros distintos.'
const ERROR_SIN_HIJOS = 'Selecciona al menos un deportista para vincular a la familia.'
const ERROR_DEPORTISTA_INVALIDO = 'Uno de los deportistas seleccionados ya no es válido.'
const ERROR_PERSONA_INEXISTENTE = 'Esa persona ya no existe.'
const ERROR_PERSONA_SIN_USUARIO = 'Esa persona todavía no tiene acceso propio a la aplicación.'
const ERROR_EMAIL_ADMIN = 'Ese email está restringido y no se puede usar como tutor. Elige otro.'

// Alta de tutor con cuenta propia (issue #251, Fase 1 del análisis #239;
// modelo de familia como unidad desde la issue #302) — mismo patrón que
// POST /api/deportistas (persona + usuario + persona_roles + enviarInvitacion),
// añadiendo una fila en familias, el vínculo del tutor como su contacto
// principal (familia_tutores) y el vínculo con uno o varios deportistas ya
// existentes (familiares_deportista, colgado de la familia, no del tutor).
// Alimenta app/familia (vista mínima de hijos vinculados).
//
// Desde la issue #304: `personaId` en vez de `nombre`/`email` vincula como
// tutor a una persona ya existente en el club (p. ej. un deportista), sin
// crear una segunda persona/usuario ni enviar invitación — conserva su
// login actual, solo se le añade el rol `tutor` si no lo tenía ya.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, email, personaId, deportistaIds } = await peticion.json()
  const vinculaPersonaExistente = !!personaId

  if (!vinculaPersonaExistente && (!nombre?.trim() || !email?.trim())) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  if (!Array.isArray(deportistaIds) || deportistaIds.length === 0) {
    return NextResponse.json({ error: ERROR_SIN_HIJOS }, { status: 400 })
  }

  const nombreTrim = nombre?.trim()
  const emailTrim = email?.trim()

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarEsAdmin(client)
      if (!esAdmin) return { esAdmin, error: null, nuevoUsuarioId: null }

      const { rows: deportistasValidos } = await client.query<{ id: string }>(
        `select p.id
           from personas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
          where p.id = any($1::uuid[])`,
        [deportistaIds]
      )
      if (deportistasValidos.length !== new Set(deportistaIds).size) {
        return { esAdmin, error: ERROR_DEPORTISTA_INVALIDO, nuevoUsuarioId: null }
      }

      let tutorPersonaId: string
      let nuevoUsuarioId: string | null = null

      if (vinculaPersonaExistente) {
        const { rows: personaRows } = await client.query<{ id: string; usuario_id: string | null; es_admin_persona: boolean }>(
          `select p.id, u.id as usuario_id,
                  exists (select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin') as es_admin_persona
             from personas p left join usuarios u on u.persona_id = p.id where p.id = $1`,
          [personaId]
        )
        const fila = personaRows[0]
        if (!fila) return { esAdmin, error: ERROR_PERSONA_INEXISTENTE, nuevoUsuarioId: null }
        if (!fila.usuario_id) return { esAdmin, error: ERROR_PERSONA_SIN_USUARIO, nuevoUsuarioId: null }
        if (fila.es_admin_persona) return { esAdmin, error: ERROR_EMAIL_ADMIN, nuevoUsuarioId: null }
        tutorPersonaId = fila.id
      } else {
        const { rows: emailAdmin } = await client.query(
          `select 1 from usuarios u
             join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'admin'
            where u.email ilike $1`,
          [emailTrim]
        )
        if (emailAdmin.length > 0) {
          return { esAdmin, error: ERROR_EMAIL_ADMIN, nuevoUsuarioId: null }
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
        tutorPersonaId = personaRows[0].id

        const { rows: usuarioRows } = await client.query<{ id: string }>(
          'insert into usuarios (persona_id, email) values ($1, $2) returning id',
          [tutorPersonaId, emailTrim]
        )
        nuevoUsuarioId = usuarioRows[0].id
      }

      await client.query(
        `insert into persona_roles (persona_id, rol, club_id) values ($1, 'tutor', club_unico_id())
         on conflict (persona_id, rol, club_id) do nothing`,
        [tutorPersonaId]
      )

      const { rows: familiaRows } = await client.query<{ id: string }>(
        'insert into familias (club_id) values (club_unico_id()) returning id'
      )
      const familiaId = familiaRows[0].id

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)',
        [familiaId, tutorPersonaId]
      )

      for (const deportistaId of deportistaIds) {
        await client.query(
          'insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)',
          [familiaId, deportistaId]
        )
      }

      return { esAdmin, error: null, nuevoUsuarioId }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'Solo un administrador puede invitar' }, { status: 403 })
    }

    if (resultado.error) {
      return NextResponse.json({ error: resultado.error }, { status: 400 })
    }

    if (resultado.nuevoUsuarioId) {
      await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim, nombreTrim, 'tutor')
    }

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
