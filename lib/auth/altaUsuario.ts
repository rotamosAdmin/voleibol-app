import type { PoolClient } from 'pg'
import { hashContrasena } from './contrasena'
import { generarContrasenaTemporal } from './contrasenaTemporal'
import type { MetodoAutenticacion } from './constantesAuth'

export type { MetodoAutenticacion }

const REGEX_USERNAME = /^[a-z0-9._-]{3,30}$/i

/**
 * Valida nombre de usuario/email según el método de alta elegido y
 * normaliza a null el campo que no aplica (p. ej. un email enviado con
 * `metodo = 'usuario'` se ignora, igual que ya se ignoraban campos no
 * usados en los formularios existentes).
 */
export function validarMetodoAutenticacion(
  metodo: MetodoAutenticacion,
  email: string | undefined,
  username: string | undefined
): { error: string | null; emailTrim: string | null; usernameTrim: string | null } {
  const emailTrim = email?.trim() || null
  const usernameTrim = username?.trim() || null

  if ((metodo === 'email' || metodo === 'ambos') && !emailTrim) {
    return { error: 'El email es obligatorio con el método de acceso elegido.', emailTrim, usernameTrim }
  }
  if ((metodo === 'usuario' || metodo === 'ambos') && !usernameTrim) {
    return { error: 'El nombre de usuario es obligatorio con el método de acceso elegido.', emailTrim, usernameTrim }
  }
  if (usernameTrim && !REGEX_USERNAME.test(usernameTrim)) {
    return {
      error:
        'El nombre de usuario debe tener entre 3 y 30 caracteres: letras, números, puntos, guiones o guion bajo, sin espacios.',
      emailTrim,
      usernameTrim,
    }
  }

  return {
    error: null,
    emailTrim: metodo === 'usuario' ? null : emailTrim,
    usernameTrim: metodo === 'email' ? null : usernameTrim,
  }
}

/**
 * Inserta el usuario con el método ya validado (`validarMetodoAutenticacion`).
 * Con email, se mantiene el flujo de invitación existente (issue #180):
 * `password_hash` queda NULL hasta que acepte el enlace. Sin email (solo
 * usuario), no hay invitación posible — se crea con una contraseña temporal
 * aleatoria (feature #647; antes, la fija "PASSWORD", que permitía a
 * cualquiera que supiera el usuario adelantarse a su titular) forzada a
 * cambiar en el primer login, y se devuelve en claro para que quien da el
 * alta la vea una sola vez y se la haga llegar por otro medio.
 */
export async function crearUsuarioConMetodo(
  client: PoolClient,
  personaId: string,
  emailTrim: string | null,
  usernameTrim: string | null
): Promise<{ id: string; requiereInvitacion: boolean; contrasenaTemporal: string | null }> {
  const requiereInvitacion = emailTrim !== null
  const contrasenaTemporal = requiereInvitacion ? null : generarContrasenaTemporal()
  const passwordHash = contrasenaTemporal === null ? null : hashContrasena(contrasenaTemporal)

  const { rows } = await client.query<{ id: string }>(
    `insert into usuarios (persona_id, email, username, password_hash, debe_cambiar_contrasena)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [personaId, emailTrim, usernameTrim, passwordHash, !requiereInvitacion]
  )

  return { id: rows[0].id, requiereInvitacion, contrasenaTemporal }
}
