import type { PoolClient } from 'pg'
import { hashContrasena } from './contrasena'
import { fijarContrasenaUsuario } from './credenciales'
import { generarContrasenaTemporal } from './contrasenaTemporal'

/**
 * Inserta la cuenta de una persona ya creada. El email, opcional, llega ya
 * validado (`validarEmailOpcional`, lib/validacionEmail.ts): toda cuenta lleva
 * nombre de usuario nominal y el email solo decide si hay invitación. El nombre de usuario lo
 * asigna la base de datos (trigger `asignar_username_nominal`, feature
 * #144): nombre.apellidos, con número si ya existe. Con email, se mantiene
 * el flujo de invitación existente (issue #180): `password_hash` queda NULL
 * hasta que acepte el enlace. Sin email no hay invitación posible — se crea
 * con una contraseña temporal aleatoria (feature #647) forzada a cambiar en
 * el primer login, y se devuelve en claro para que quien da el alta la vea
 * una sola vez y se la haga llegar por otro medio junto con el usuario.
 *
 * `contrasenaTemporal: true` da la contraseña temporal aunque haya email, sin
 * invitación: el instalador de club (feature #786) crea el primer admin
 * desde la consola, donde no hay envío de emails.
 */
export async function crearUsuario(
  client: PoolClient,
  personaId: string,
  emailTrim: string | null,
  { contrasenaTemporal: forzarContrasenaTemporal = false }: { contrasenaTemporal?: boolean } = {}
): Promise<{ id: string; username: string; requiereInvitacion: boolean; contrasenaTemporal: string | null }> {
  const requiereInvitacion = emailTrim !== null && !forzarContrasenaTemporal
  const contrasenaTemporal = requiereInvitacion ? null : generarContrasenaTemporal()
  const passwordHash = contrasenaTemporal === null ? null : await hashContrasena(contrasenaTemporal)

  const { rows } = await client.query<{ id: string; username: string }>(
    `insert into usuarios (persona_id, email, debe_cambiar_contrasena)
     values ($1, $2, $3)
     returning id, username`,
    [personaId, emailTrim, !requiereInvitacion]
  )
  // La contraseña va a `credenciales_usuario`, que no escribe una transacción
  // de usuario: `fijar_contrasena_usuario()` comprueba que quien da el alta
  // gestiona personas (techdebt #1041).
  if (passwordHash !== null) await fijarContrasenaUsuario(client, rows[0].id, passwordHash, null)

  return { id: rows[0].id, username: rows[0].username, requiereInvitacion, contrasenaTemporal }
}

/** Inserta la persona con su nombre en tres partes y devuelve su id. */
export async function insertarPersona(
  client: PoolClient,
  nombre: { nombrePila: string; primerApellido: string; segundoApellido: string | null }
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into personas (nombre_pila, primer_apellido, segundo_apellido, club_id)
     values ($1, $2, $3, club_unico_id()) returning id`,
    [nombre.nombrePila, nombre.primerApellido, nombre.segundoApellido]
  )
  return rows[0].id
}

export async function existeCuentaConEmail(client: PoolClient, emailTrim: string | null): Promise<boolean> {
  if (!emailTrim) return false
  const { rows } = await client.query('select 1 from usuarios_completos where lower(email) = lower($1) limit 1', [emailTrim])
  return rows.length > 0
}
