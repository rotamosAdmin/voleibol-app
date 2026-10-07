import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador, remitente } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { crearToken } from './tokens'

/**
 * Busca el perfil por email, genera un token de recuperación
 * (`crearToken`, tipo `recuperacion`) y envía el enlace por email. Si el
 * email no corresponde a ningún perfil, no hace nada — igual que el resto
 * del flujo de recuperación (issue #8), no revela si un email existe.
 *
 * Compartida por `solicitarRecuperacion()` (lib/actions/auth.ts, que
 * comprueba el bloqueo del perfil antes de llamar) y
 * `enviarEnlaceRestablecerContrasenaPersona()` (app/admin/personas/actions.ts,
 * antes app/admin/entrenadores/actions.ts — issue #276 — que no lo
 * comprueba — issue #179).
 */
export async function enviarEnlaceRecuperacion(email: string): Promise<void> {
  const trimmed = email.trim()
  if (!trimmed) return

  // Igualdad exacta sin mayúsculas, nunca `ilike` (bugfix #651): `_`/`%` del
  // email escrito serían comodines y el token de otra cuenta se enviaría a
  // la dirección escrita (`to: trimmed`), no a la del perfil encontrado.
  const perfilId = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      'select id from usuarios where lower(email) = lower($1) limit 1',
      [trimmed]
    )
    return rows[0]?.id ?? null
  })
  if (!perfilId) return

  const token = await crearToken(perfilId, 'recuperacion')
  const enlace = `${await origenActual()}/restablecer-contrasena?token=${token}`
  const club = await obtenerClubActual()

  await crearTransportador().sendMail({
    from: remitente(club.nombre),
    to: trimmed,
    subject: 'Restablece tu contraseña',
    text: `Para crear una nueva contraseña, abre este enlace (caduca en 1 hora):\n\n${enlace}\n\nSi tú no has solicitado esto, ignora este email.`,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: #1c2a1e; max-width: 480px;">
        <h2 style="color:#1E5B25; margin:0 0 16px; font-size:18px;">Restablece tu contraseña</h2>
        <p style="margin:0 0 16px; font-size:14px;">Para crear una nueva contraseña, abre este enlace (caduca en 1 hora):</p>
        <p style="margin:0 0 16px;"><a href="${enlace}" style="color:#1E5B25;">${enlace}</a></p>
        <p style="margin:0; font-size:13px; color:#666;">Si tú no has solicitado esto, ignora este email.</p>
      </div>
    `,
  })
}
