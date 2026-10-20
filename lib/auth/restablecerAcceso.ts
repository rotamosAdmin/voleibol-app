import type { PoolClient } from 'pg'
import { hashContrasena } from './contrasena'
import { generarContrasenaTemporal } from './contrasenaTemporal'
import { revocarSesionesUsuario } from './sesion'
import { condicionSolicitudRestablecimiento } from '@/lib/operaciones/solicitudRestablecimiento'

/**
 * Fija una contraseña temporal aleatoria en la cuenta activa de `personaId`
 * (feature #646) y la devuelve en claro — quien la genera la ve una sola
 * vez y se la hace llegar por otro medio. `debe_cambiar_contrasena` obliga
 * a cambiarla en el primer acceso (proxy.ts), se cierran todas sus
 * sesiones abiertas, y las solicitudes de
 * restablecimiento abiertas de esa persona quedan resueltas por
 * `resueltaPor`. null = la persona no tiene cuenta activa.
 *
 * Dentro de la transacción de quien llama, que ya ha comprobado el permiso
 * (`comprobarPermisoSobrePersonas`). Tras el commit, quien llama debe
 * olvidar los bloqueos de login de la cuenta (`olvidarFallosLogin`).
 */
export async function fijarContrasenaTemporal(
  client: PoolClient,
  personaId: string,
  resueltaPor: string
): Promise<{ usuarioId: string; contrasena: string } | null> {
  const contrasena = generarContrasenaTemporal()
  const { rows } = await client.query<{ id: string }>(
    `update usuarios set password_hash = $1, debe_cambiar_contrasena = true
      where persona_id = $2 and activo
      returning id`,
    [await hashContrasena(contrasena), personaId]
  )
  if (!rows[0]) return null

  // Con la contraseña anterior pudo abrirse sesión en otro dispositivo.
  await revocarSesionesUsuario(client, rows[0].id)

  await client.query(
    `update operaciones o set estado = 'resuelta', resuelta_en = now(), resuelta_por = $2
      where o.persona_id = $1 and o.estado = 'abierta' and ${condicionSolicitudRestablecimiento('o')}`,
    [personaId, resueltaPor]
  )
  return { usuarioId: rows[0].id, contrasena }
}
