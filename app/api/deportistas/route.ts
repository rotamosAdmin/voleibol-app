import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarEsAdmin } from '@/lib/db/comprobarEsAdmin'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre, email o nombre de usuario. Usa otros distintos.'

// Alta de deportista con cuenta propia (issue #250, Fase 1 del análisis #239) —
// mismo patrón que POST /api/entrenadores (persona + usuario + persona_roles
// + enviarInvitacion), en ruta propia porque esa ruta da de alta
// explícitamente admin/entrenador, no deportista/familia (ver su propio
// comentario). Alimenta la lista de "deportistas disponibles" que
// app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts ya usa desde la #249.
// `metodo`/`username` (issue #502): igual que en /api/entrenadores.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, email, username, metodo } = await peticion.json()

  if (!nombre?.trim()) {
    return NextResponse.json({ error: 'El nombre es obligatorio' }, { status: 400 })
  }

  const metodoTrim: MetodoAutenticacion = metodo ?? 'email'
  const { error: errorMetodo, emailTrim, usernameTrim } = validarMetodoAutenticacion(metodoTrim, email, username)
  if (errorMetodo) {
    return NextResponse.json({ error: errorMetodo }, { status: 400 })
  }

  const nombreTrim = nombre.trim()

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarEsAdmin(client)
      if (!esAdmin) return { esAdmin, error: null, nuevoUsuarioId: null, requiereInvitacion: false }

      const { rows: existentes } = await client.query(
        `select 1 from personas where nombre ilike $1
         union all
         select 1 from usuarios where $2::text is not null and email ilike $2
         union all
         select 1 from usuarios where $3::text is not null and username ilike $3
         limit 1`,
        [nombreTrim, emailTrim, usernameTrim]
      )
      if (existentes.length > 0) {
        return { esAdmin, error: ERROR_DUPLICADO, nuevoUsuarioId: null, requiereInvitacion: false }
      }

      const { rows: personaRows } = await client.query<{ id: string }>(
        'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
        [nombreTrim]
      )
      const personaId = personaRows[0].id

      const { id: nuevoUsuarioId, requiereInvitacion } = await crearUsuarioConMetodo(
        client,
        personaId,
        emailTrim,
        usernameTrim
      )

      await client.query(
        "insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())",
        [personaId]
      )

      return { esAdmin, error: null, nuevoUsuarioId, requiereInvitacion }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'Solo un administrador puede invitar' }, { status: 403 })
    }

    if (resultado.error || !resultado.nuevoUsuarioId) {
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido invitar' }, { status: 400 })
    }

    if (resultado.requiereInvitacion) {
      await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim!, nombreTrim, 'deportista')
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar deportista:', error)
    return NextResponse.json(
      { error: 'No se ha podido invitar: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
