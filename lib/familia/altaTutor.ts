import { NextResponse } from 'next/server'
import type { PoolClient } from 'pg'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { crearUsuario, existeCuentaConEmail, insertarPersona } from '@/lib/auth/altaUsuario'
import { validarEmailOpcional } from '@/lib/validacionEmail'
import { nombreCompleto, validarNombrePersona, type NombrePersona } from '@/lib/personas/nombrePersona'
import { datosSeguros } from '@/lib/actions/erroresBD'

/**
 * Alta de un tutor con cuenta propia, compartida por `POST /api/familias`
 * (familia nueva) y `POST /api/familias/[id]/tutores` (otro tutor de una
 * familia existente) — techdebt #908. Cada ruta sigue comprobando sesión y
 * permiso en su propio punto de entrada.
 */

export const ERROR_DUPLICADO = 'Ya existe una cuenta con ese email. Usa otro distinto.'
const ERROR_PERSONA_INEXISTENTE = 'Esa persona ya no existe.'
const ERROR_PERSONA_SIN_USUARIO = 'Esa persona todavía no tiene acceso propio a la aplicación.'
export const ERROR_YA_ES_TUTOR = 'Esa persona ya es tutora de esta familia.'
const ERROR_EMAIL_ADMIN = 'Ese email está restringido y no se puede usar como tutor. Elige otro.'

export type DatosTutor = {
  /** Persona ya existente del club a la que se vincula (conserva su login). */
  personaId: string | null
  /** Persona nueva: nombre y apellidos validados. */
  nombreTutor: NombrePersona | null
  emailTrim: string | null
  nombreTrim: string
}

/**
 * Feature #144: nombre y apellidos por separado; el usuario lo calcula la
 * base de datos y el email es opcional (sin él, contraseña temporal). Con
 * `personaId` (issue #304) no se pide nada más.
 */
export function leerDatosTutor(cuerpo: {
  nombre?: unknown
  primerApellido?: unknown
  segundoApellido?: unknown
  email?: unknown
  personaId?: unknown
}): { ok: true; datos: DatosTutor } | { ok: false; respuesta: NextResponse } {
  const personaId = cuerpo.personaId ? String(cuerpo.personaId) : null
  let nombreTutor: NombrePersona | null = null
  if (!personaId) {
    const validacionNombre = validarNombrePersona({
      nombre: cuerpo.nombre as string,
      primerApellido: cuerpo.primerApellido as string,
      segundoApellido: cuerpo.segundoApellido as string,
    })
    if (validacionNombre.error !== null) {
      return { ok: false, respuesta: NextResponse.json({ error: validacionNombre.error }, { status: 400 }) }
    }
    nombreTutor = validacionNombre.nombre
  }

  const validacionEmail = personaId ? { ok: true as const, email: null } : validarEmailOpcional(cuerpo.email)
  if (!validacionEmail.ok) {
    return { ok: false, respuesta: NextResponse.json({ error: validacionEmail.error }, { status: 400 }) }
  }

  return {
    ok: true,
    datos: {
      personaId,
      nombreTutor,
      emailTrim: validacionEmail.email,
      nombreTrim: nombreTutor ? nombreCompleto(nombreTutor) : '',
    },
  }
}

export type ResultadoTutor =
  | { error: string }
  | { error: null; tutorPersonaId: string; nuevoUsuarioId: string | null; username: string | null; requiereInvitacion: boolean; contrasenaTemporal: string | null }

/**
 * Familia a la que se va a vincular al tutor: una existente (`familiaId`,
 * `POST /api/familias/[id]/tutores`) o una nueva con sus hijos (`hijoIds`,
 * `POST /api/familias`).
 */
export type DestinoTutor = { familiaId: string; hijoIds?: undefined } | { familiaId?: undefined; hijoIds: string[] }

/**
 * Una persona puede ser tutora de varias familias, pero cada una con hijos
 * distintos: con padres separados, el hijo está en dos familias y cada tutor
 * solo en la suya. Devuelve el error si `personaId` ya es tutora, en otra
 * familia, de alguno de los hijos del destino (nombrándolo), o `null`.
 */
async function errorTutorConHijoEnOtraFamilia(client: PoolClient, personaId: string, destino: DestinoTutor): Promise<string | null> {
  const { rows } = await client.query<{ tutor: string; hijo: string }>(
    `select t.nombre as tutor, h.nombre as hijo
       from familia_tutores ft
       join familiares_deportista fd on fd.familia_id = ft.familia_id
       join personas t on t.id = ft.persona_id
       join personas h on h.id = fd.persona_deportista_id
      where ft.persona_id = $1
        and ft.familia_id is distinct from $2::uuid
        and fd.persona_deportista_id = any(
          case when $2::uuid is not null
               then array(select persona_deportista_id from familiares_deportista where familia_id = $2::uuid)
               else $3::uuid[] end)
      order by h.nombre
      limit 1`,
    [personaId, destino.familiaId ?? null, destino.hijoIds ?? null]
  )
  return rows[0] ? `${rows[0].tutor} ya es tutor de ${rows[0].hijo} en otra familia.` : null
}

/**
 * Dentro de la transacción: localiza a la persona existente o crea persona +
 * usuario, y le da el rol `tutor`. No toca la familia. Con una persona
 * existente rechaza a quien ya es tutor de esa familia o, en otra familia, de
 * alguno de sus hijos.
 */
export async function prepararTutor(client: PoolClient, datos: DatosTutor, destino: DestinoTutor): Promise<ResultadoTutor> {
  let tutorPersonaId: string
  let nuevoUsuarioId: string | null = null
  let username: string | null = null
  let requiereInvitacion = false
  let contrasenaTemporal: string | null = null

  if (datos.personaId) {
    const { rows: personaRows } = await client.query<{ id: string; usuario_id: string | null; es_admin_persona: boolean }>(
      `select p.id, u.id as usuario_id,
              exists (select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin') as es_admin_persona
         from personas p left join usuarios u on u.persona_id = p.id where p.id = $1`,
      [datos.personaId]
    )
    const fila = personaRows[0]
    if (!fila) return { error: ERROR_PERSONA_INEXISTENTE }
    if (!fila.usuario_id) return { error: ERROR_PERSONA_SIN_USUARIO }
    if (fila.es_admin_persona) return { error: ERROR_EMAIL_ADMIN }

    if (destino.familiaId) {
      const { rows: yaTutor } = await client.query('select 1 from familia_tutores where familia_id = $1 and persona_id = $2', [destino.familiaId, fila.id])
      if (yaTutor.length > 0) return { error: ERROR_YA_ES_TUTOR }
    }

    const errorHijo = await errorTutorConHijoEnOtraFamilia(client, fila.id, destino)
    if (errorHijo) return { error: errorHijo }

    tutorPersonaId = fila.id
  } else {
    if (datos.emailTrim) {
      const { rows: emailAdmin } = await client.query(
        `select 1 from usuarios_completos u
           join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'admin'
          where lower(u.email) = lower($1)`,
        [datos.emailTrim]
      )
      if (emailAdmin.length > 0) return { error: ERROR_EMAIL_ADMIN }
    }

    if (await existeCuentaConEmail(client, datos.emailTrim)) return { error: ERROR_DUPLICADO }

    tutorPersonaId = await insertarPersona(client, datos.nombreTutor!)

    const creado = await crearUsuario(client, tutorPersonaId, datos.emailTrim)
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

  return { error: null, tutorPersonaId, nuevoUsuarioId, username, requiereInvitacion, contrasenaTemporal }
}

/** Tras la transacción: invita si hace falta y responde; sin email, la contraseña temporal (feature #647) solo viaja en esta respuesta. */
export async function responderAltaTutor(
  resultado: { nuevoUsuarioId: string | null; requiereInvitacion: boolean; username: string | null; contrasenaTemporal: string | null },
  datos: DatosTutor
) {
  if (resultado.nuevoUsuarioId && resultado.requiereInvitacion) {
    await enviarInvitacion(resultado.nuevoUsuarioId, datos.emailTrim!, datos.nombreTrim, 'tutor')
  }
  return NextResponse.json({ ok: true, username: resultado.username, contrasenaTemporal: resultado.contrasenaTemporal })
}

/** Respuesta a un fallo inesperado: el email duplicado (carrera) es un 400; el resto, un 500 sin detalles. */
export function responderErrorAltaTutor(error: unknown, contexto: string) {
  if ((error as { code?: string }).code === '23505') {
    return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
  }
  console.error(contexto, datosSeguros(error))
  return NextResponse.json({ error: 'No se ha podido invitar. Inténtalo de nuevo.' }, { status: 500 })
}
