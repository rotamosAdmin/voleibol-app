import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { crearUsuario, existeCuentaConEmail, insertarPersona, validarEmailCuenta } from '@/lib/auth/altaUsuario'
import { nombreCompleto, validarNombrePersona, type NombrePersona } from '@/lib/personas/nombrePersona'
import { datosSeguros } from '@/lib/actions/erroresBD'

const ERROR_DUPLICADO = 'Ya existe una cuenta con ese email. Usa otro distinto.'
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

  const { nombre, primerApellido, segundoApellido, email, personaId } = await peticion.json()
  const vinculaPersonaExistente = !!personaId

  // Feature #144: nombre y apellidos por separado; el usuario lo calcula la
  // base de datos y el email es opcional (sin él, contraseña temporal).
  let nombreTutor: NombrePersona | null = null
  if (!vinculaPersonaExistente) {
    const validacionNombre = validarNombrePersona({ nombre, primerApellido, segundoApellido })
    if (validacionNombre.error !== null) {
      return NextResponse.json({ error: validacionNombre.error }, { status: 400 })
    }
    nombreTutor = validacionNombre.nombre
  }

  const emailTrim = vinculaPersonaExistente ? null : validarEmailCuenta(email)
  const nombreTrim = nombreTutor ? nombreCompleto(nombreTutor) : ''

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      const sinCambios = { nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      const { rows: familiaRows } = await client.query('select 1 from familias where id = $1', [familiaId])
      if (familiaRows.length === 0) {
        return { esAdmin, error: ERROR_FAMILIA_INEXISTENTE, ...sinCambios }
      }

      let tutorPersonaId: string
      let nuevoUsuarioId: string | null = null
      let username: string | null = null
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

        if (await existeCuentaConEmail(client, emailTrim)) {
          return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
        }

        tutorPersonaId = await insertarPersona(client, nombreTutor!)

        const creado = await crearUsuario(client, tutorPersonaId, emailTrim)
        nuevoUsuarioId = creado.id
        username = creado.username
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

      return { esAdmin, error: null, nuevoUsuarioId, username, requiereInvitacion, contrasenaTemporal }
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
    return NextResponse.json({ ok: true, username: resultado.username, contrasenaTemporal: resultado.contrasenaTemporal })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar tutor:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se ha podido invitar. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}
