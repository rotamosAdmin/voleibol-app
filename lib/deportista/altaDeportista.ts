import type { PoolClient } from 'pg'
import { crearUsuario, existeCuentaConEmail } from '@/lib/auth/altaUsuario'
import { validarEmailOpcional } from '@/lib/validacionEmail'
import { validarNombrePersona, type NombrePersona } from '@/lib/personas/nombrePersona'
import { interpretarFechaNacimiento, puedeTenerCuentaPropia, type FechaNacimiento } from '@/lib/fechaNacimiento'

export const ERROR_DUPLICADO = 'Ya existe una cuenta con ese email. Usa otro distinto.'
export const ERROR_MENOR_DE_14 = 'Un deportista menor de 14 años no puede tener cuenta propia.'

export type DatosAltaDeportista = {
  nombre?: string
  primerApellido?: string
  segundoApellido?: string
  fechaNacimiento?: string
  mayorDe14SinFecha?: boolean
  crearCuenta?: boolean
  email?: string
}

export type AltaDeportistaValidada = {
  nombre: NombrePersona
  fecha: FechaNacimiento | null
  mayorDe14: boolean
  conCuenta: boolean
  emailTrim: string | null
}

/**
 * Validación sin base de datos del alta de un deportista nuevo — extraída
 * de POST /api/deportistas (feature #637) para que la importación por CSV
 * aplique exactamente las mismas reglas que el alta individual: nombre y
 * primer apellido obligatorios (feature #144), fecha "2012" o "01/07/2012" (feature #579), "mayor de 14"
 * solo cuenta sin fecha (feature #622), y un menor de 14 sin cuenta.
 */
export function validarAltaDeportista(
  datos: DatosAltaDeportista,
  hoyISO: string
): { error: string; datos: null } | { error: null; datos: AltaDeportistaValidada } {
  const validacionNombre = validarNombrePersona(datos)
  if (validacionNombre.error !== null) return { error: validacionNombre.error, datos: null }
  const nombre = validacionNombre.nombre

  const interpretada = interpretarFechaNacimiento(datos.fechaNacimiento ?? '', hoyISO)
  if (interpretada.error) return { error: interpretada.error, datos: null }
  const fecha = interpretada.fecha

  const conCuenta = datos.crearCuenta === true
  const mayorDe14 = !fecha && datos.mayorDe14SinFecha === true
  if (conCuenta && !puedeTenerCuentaPropia(fecha?.fechaISO ?? null, mayorDe14, hoyISO)) {
    return { error: ERROR_MENOR_DE_14, datos: null }
  }

  const validacionEmail = conCuenta ? validarEmailOpcional(datos.email) : { ok: true as const, email: null }
  if (!validacionEmail.ok) return { error: validacionEmail.error, datos: null }

  return { error: null, datos: { nombre, fecha, mayorDe14, conCuenta, emailTrim: validacionEmail.email } }
}

/**
 * Inserta persona + rol `deportista` (+ cuenta si `conCuenta`) dentro de la
 * transacción de quien llama, que ya ha comprobado el permiso. No envía la
 * invitación: eso va fuera de la transacción, una vez confirmada. Con
 * cuenta, devuelve su nombre de usuario nominal (feature #144) y, sin
 * email, su contraseña temporal (feature #647).
 */
export async function insertarDeportista(
  client: PoolClient,
  alta: AltaDeportistaValidada
): Promise<
  | {
      error: string
      personaId: null
      nuevoUsuarioId: null
      username: null
      requiereInvitacion: false
      contrasenaTemporal: null
    }
  | {
      error: null
      personaId: string
      nuevoUsuarioId: string | null
      username: string | null
      requiereInvitacion: boolean
      contrasenaTemporal: string | null
    }
> {
  if (await existeCuentaConEmail(client, alta.emailTrim)) {
    return { error: ERROR_DUPLICADO, personaId: null, nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
  }

  const { rows: personaRows } = await client.query<{ id: string }>(
    `insert into personas (nombre_pila, primer_apellido, segundo_apellido, fecha_nacimiento, fecha_nacimiento_solo_anio, mayor_de_14_sin_fecha, club_id)
     values ($1, $2, $3, $4, $5, $6, club_unico_id()) returning id`,
    [
      alta.nombre.nombrePila,
      alta.nombre.primerApellido,
      alta.nombre.segundoApellido,
      alta.fecha?.fechaISO ?? null,
      alta.fecha?.soloAnio ?? false,
      alta.mayorDe14,
    ]
  )
  const personaId = personaRows[0].id

  await client.query(
    "insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())",
    [personaId]
  )

  if (!alta.conCuenta) {
    return { error: null, personaId, nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
  }

  const { id, username, requiereInvitacion, contrasenaTemporal } = await crearUsuario(client, personaId, alta.emailTrim)
  return { error: null, personaId, nuevoUsuarioId: id, username, requiereInvitacion, contrasenaTemporal }
}
