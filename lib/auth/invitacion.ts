import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { crearToken } from './tokens'

/**
 * Genera un token de invitación (`crearToken`, tipo `invitacion`) para un
 * perfil ya creado y le envía el enlace por email para que fije su
 * contraseña inicial. Sustituye a `supabaseAdmin.auth.admin.inviteUserByEmail`
 * (sub-issue 120.4, issue #180) — llamada por `POST /api/entrenadores`
 * justo después de insertar el perfil. `rol` solo cambia el texto del
 * email: la misma ruta también invita administradores, no solo entrenadores.
 */
const ROL_TEXTO: Record<'admin' | 'entrenador' | 'deportista' | 'tutor', string> = {
  admin: 'administrador/a',
  entrenador: 'entrenador/a',
  deportista: 'deportista/a',
  tutor: 'tutor/a',
}

export async function enviarInvitacion(
  perfilId: string,
  email: string,
  nombre: string,
  rol: 'admin' | 'entrenador' | 'deportista' | 'tutor' = 'entrenador'
): Promise<void> {
  const token = await crearToken(perfilId, 'invitacion')
  const enlace = `${await origenActual()}/aceptar-invitacion?token=${token}`
  const rolTexto = ROL_TEXTO[rol]
  const club = await obtenerClubActual()

  await crearTransportador().sendMail({
    from: `"Gestión ${club.nombre}" <${process.env.SMTP_USER}>`,
    to: email,
    subject: `Te han invitado a Gestión ${club.nombre}`,
    text: `Hola ${nombre},\n\nTe han dado de alta como ${rolTexto}. Para crear tu contraseña y entrar, abre este enlace (caduca en 7 días):\n\n${enlace}\n\nSi no esperabas este email, ignóralo.`,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: #1c2a1e; max-width: 480px;">
        <h2 style="color:#1E5B25; margin:0 0 16px; font-size:18px;">Te han invitado a Gestión ${club.nombre}</h2>
        <p style="margin:0 0 16px; font-size:14px;">Hola ${nombre}, te han dado de alta como ${rolTexto}. Para crear tu contraseña y entrar, abre este enlace (caduca en 7 días):</p>
        <p style="margin:0 0 16px;"><a href="${enlace}" style="color:#1E5B25;">${enlace}</a></p>
        <p style="margin:0; font-size:13px; color:#666;">Si no esperabas este email, ignóralo.</p>
      </div>
    `,
  })
}
