import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre, email o nombre de usuario. Usa otros distintos.'
const ERROR_FAMILIA_INEXISTENTE = 'Esa familia ya no existe.'
const ERROR_PERSONA_INEXISTENTE = 'Esa persona ya no existe.'
const ERROR_PERSONA_SIN_USUARIO = 'Esa persona todavía no tiene acceso propio a la aplicación.'
const ERROR_YA_ES_TUTOR = 'Esa persona ya es tutora de esta familia.'
const ERROR_EMAIL_ADMIN = 'Ese email está restringido y no se puede usar como tutor. Elige otro.'

/**
 * Añade un segundo (o sucesivo) tutor a una familia ya existente (issue
 * #303) — mismo mecanismo de invitación que `POST /api/familias` (persona +
 * usuario + persona_roles 'tutor' + enviarInvitacion), pero sin crear una
 * familia nueva ni vincular deportistas: solo la fila en `familia_tutores`,
 * siempre con `es_contacto_principal = false` (quien ya lo sea no cambia;
 * marcar a otro como principal es una acción aparte, ver `marcarContactoPrincipal`).
 *
 * Desde la issue #304: `personaId` en vez de `nombre`/`email` vincula como
 * tutor a una persona ya existente en el club, conservando su login actual
 * (mismo criterio que `POST /api/familias`).
 */
export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: familiaId } = await params
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, email, username, metodo, personaId } = await peticion.json()
  const vinculaPersonaExistente = !!personaId

  if (!vinculaPersonaExistente && !nombre?.trim()) {
    return NextResponse.json({ error: 'El nombre es obligatorio' }, { status: 400 })
  }

  const metodoTrim: MetodoAutenticacion = metodo ?? 'email'
  const { error: errorMetodo, emailTrim, usernameTrim } = vinculaPersonaExistente
    ? { error: null, emailTrim: null, usernameTrim: null }
    : validarMetodoAutenticacion(metodoTrim, email, username)
  if (errorMetodo) {
    return NextResponse.json({ error: errorMetodo }, { status: 400 })
  }

  const nombreTrim = nombre?.trim()

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      const sinCambios = { nuevoUsuarioId: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      const { rows: familiaRows } = await client.query('select 1 from familias where id = $1', [familiaId])
      if (familiaRows.length === 0) {
        return { esAdmin, error: ERROR_FAMILIA_INEXISTENTE, ...sinCambios }
      }

      let tutorPersonaId: string
      let nuevoUsuarioId: string | null = null
      let requiereInvitacion = false
      let contrasenaTemporal: string | null = null

      if (vinculaPersonaExistente) {
        const { rows: personaRows } = await client.query<{ id: string; usuario_id: string | null; es_admin_persona: boolean }>(
          `select p.id, u.id as usuario_id,
                  exists (select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin') as es_admin_persona
             from personas p left join usuarios u on u.persona_id = p.id where p.id = $1`,
          [personaId]
        )
        const fila = personaRows[0]
        if (!fila) return { esAdmin, error: ERROR_PERSONA_INEXISTENTE, ...sinCambios }
        if (!fila.usuario_id) return { esAdmin, error: ERROR_PERSONA_SIN_USUARIO, ...sinCambios }
        if (fila.es_admin_persona) return { esAdmin, error: ERROR_EMAIL_ADMIN, ...sinCambios }

        const { rows: yaTutor } = await client.query(
          'select 1 from familia_tutores where familia_id = $1 and persona_id = $2',
          [familiaId, fila.id]
        )
        if (yaTutor.length > 0) return { esAdmin, error: ERROR_YA_ES_TUTOR, ...sinCambios }

        tutorPersonaId = fila.id
      } else {
        if (emailTrim) {
          const { rows: emailAdmin } = await client.query(
            `select 1 from usuarios u
               join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'admin'
              where lower(u.email) = lower($1)`,
            [emailTrim]
          )
          if (emailAdmin.length > 0) {
            return { esAdmin, error: ERROR_EMAIL_ADMIN, ...sinCambios }
          }
        }

        const { rows: existentes } = await client.query(
          `select 1 from personas where lower(nombre) = lower($1)
           union all
           select 1 from usuarios where $2::text is not null and lower(email) = lower($2)
           union all
           select 1 from usuarios where $3::text is not null and lower(username) = lower($3)
           limit 1`,
          [nombreTrim, emailTrim, usernameTrim]
        )
        if (existentes.length > 0) {
          return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
        }

        const { rows: personaRows } = await client.query<{ id: string }>(
          'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
          [nombreTrim]
        )
        tutorPersonaId = personaRows[0].id

        const creado = await crearUsuarioConMetodo(client, tutorPersonaId, emailTrim, usernameTrim)
        nuevoUsuarioId = creado.id
        requiereInvitacion = creado.requiereInvitacion
        contrasenaTemporal = creado.contrasenaTemporal
      }

      await client.query(
        `insert into persona_roles (persona_id, rol, club_id) values ($1, 'tutor', club_unico_id())
         on conflict (persona_id, rol, club_id) do nothing`,
        [tutorPersonaId]
      )

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, false)',
        [familiaId, tutorPersonaId]
      )

      return { esAdmin, error: null, nuevoUsuarioId, requiereInvitacion, contrasenaTemporal }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para invitar' }, { status: 403 })
    }

    if (resultado.error) {
      const status = resultado.error === ERROR_FAMILIA_INEXISTENTE ? 404 : 400
      return NextResponse.json({ error: resultado.error }, { status })
    }

    if (resultado.nuevoUsuarioId && resultado.requiereInvitacion) {
      await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim!, nombreTrim, 'tutor')
    }

    // Sin email, la contraseña temporal (feature #647) solo viaja en esta respuesta.
    return NextResponse.json({ ok: true, contrasenaTemporal: resultado.contrasenaTemporal })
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
