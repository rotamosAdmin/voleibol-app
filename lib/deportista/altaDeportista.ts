import type { PoolClient } from 'pg'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'
import { interpretarFechaNacimiento, puedeTenerCuentaPropia, type FechaNacimiento } from '@/lib/fechaNacimiento'

export const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre, email o nombre de usuario. Usa otros distintos.'
export const ERROR_MENOR_DE_14 = 'Un deportista menor de 14 años no puede tener cuenta propia.'

export type DatosAltaDeportista = {
  nombre?: string
  fechaNacimiento?: string
  mayorDe14SinFecha?: boolean
  crearCuenta?: boolean
  email?: string
  username?: string
  metodo?: MetodoAutenticacion
}

export type AltaDeportistaValidada = {
  nombre: string
  fecha: FechaNacimiento | null
  mayorDe14: boolean
  conCuenta: boolean
  emailTrim: string | null
  usernameTrim: string | null
}

/**
 * Validación sin base de datos del alta de un deportista nuevo — extraída
 * de POST /api/deportistas (feature #637) para que la importación por CSV
 * aplique exactamente las mismas reglas que el alta individual: nombre
 * obligatorio, fecha "2012" o "01/07/2012" (feature #579), "mayor de 14"
 * solo cuenta sin fecha (feature #622), y un menor de 14 sin cuenta.
 */
export function validarAltaDeportista(
  datos: DatosAltaDeportista
): { error: string; datos: null } | { error: null; datos: AltaDeportistaValidada } {
  const nombre = datos.nombre?.trim() ?? ''
  if (!nombre) return { error: 'El nombre es obligatorio', datos: null }

  const interpretada = interpretarFechaNacimiento(datos.fechaNacimiento ?? '')
  if (interpretada.error) return { error: interpretada.error, datos: null }
  const fecha = interpretada.fecha

  const conCuenta = datos.crearCuenta === true
  const mayorDe14 = !fecha && datos.mayorDe14SinFecha === true
  if (conCuenta && !puedeTenerCuentaPropia(fecha?.fechaISO ?? null, mayorDe14)) {
    return { error: ERROR_MENOR_DE_14, datos: null }
  }

  const { error: errorMetodo, emailTrim, usernameTrim } = conCuenta
    ? validarMetodoAutenticacion(datos.metodo ?? 'email', datos.email, datos.username)
    : { error: null, emailTrim: null, usernameTrim: null }
  if (errorMetodo) return { error: errorMetodo, datos: null }

  return { error: null, datos: { nombre, fecha, mayorDe14, conCuenta, emailTrim, usernameTrim } }
}

export async function existeCuentaConCredenciales(client: PoolClient, emailTrim: string | null, usernameTrim: string | null) {
  const { rows } = await client.query(
    `select 1 from usuarios where $1::text is not null and lower(email) = lower($1)
     union all
     select 1 from usuarios where $2::text is not null and lower(username) = lower($2)
     limit 1`,
    [emailTrim, usernameTrim]
  )
  return rows.length > 0
}

/**
 * Inserta persona + rol `deportista` (+ cuenta si `conCuenta`) dentro de la
 * transacción de quien llama, que ya ha comprobado el permiso. No envía la
 * invitación: eso va fuera de la transacción, una vez confirmada. Sin
 * email, devuelve la contraseña temporal de la cuenta (feature #647).
 */
export async function insertarDeportista(
  client: PoolClient,
  alta: AltaDeportistaValidada
): Promise<
  | { error: string; personaId: null; nuevoUsuarioId: null; requiereInvitacion: false; contrasenaTemporal: null }
  | {
      error: null
      personaId: string
      nuevoUsuarioId: string | null
      requiereInvitacion: boolean
      contrasenaTemporal: string | null
    }
> {
  const { rows: existentes } = await client.query('select 1 from personas where lower(nombre) = lower($1) limit 1', [alta.nombre])
  if (existentes.length > 0 || (await existeCuentaConCredenciales(client, alta.emailTrim, alta.usernameTrim))) {
    return { error: ERROR_DUPLICADO, personaId: null, nuevoUsuarioId: null, requiereInvitacion: false, contrasenaTemporal: null }
  }

  const { rows: personaRows } = await client.query<{ id: string }>(
    `insert into personas (nombre, fecha_nacimiento, fecha_nacimiento_solo_anio, mayor_de_14_sin_fecha, club_id)
     values ($1, $2, $3, $4, club_unico_id()) returning id`,
    [alta.nombre, alta.fecha?.fechaISO ?? null, alta.fecha?.soloAnio ?? false, alta.mayorDe14]
  )
  const personaId = personaRows[0].id

  await client.query(
    "insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())",
    [personaId]
  )

  if (!alta.conCuenta) return { error: null, personaId, nuevoUsuarioId: null, requiereInvitacion: false, contrasenaTemporal: null }

  const { id, requiereInvitacion, contrasenaTemporal } = await crearUsuarioConMetodo(
    client,
    personaId,
    alta.emailTrim,
    alta.usernameTrim
  )
  return { error: null, personaId, nuevoUsuarioId: id, requiereInvitacion, contrasenaTemporal }
}
