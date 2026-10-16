import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador, remitente } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail, type ColoresEmail } from '@/lib/email/coloresEmail'
import { pieEmail } from '@/lib/email/pieEmail'
import { extraerPrimeraCapa, obtenerTextoLegalVigente } from '@/lib/textosLegales'
import { crearToken } from './tokens'

/**
 * Genera un token de invitación (`crearToken`, tipo `invitacion`) para un
 * perfil ya creado y le envía el enlace por email para que fije su
 * contraseña inicial. Sustituye a `supabaseAdmin.auth.admin.inviteUserByEmail`
 * (sub-issue 120.4, issue #180) — llamada por `POST /api/entrenadores`
 * justo después de insertar el perfil. `rol` solo cambia el texto del
 * email: la misma ruta también invita administradores, no solo entrenadores.
 */
type RolInvitacion = 'admin' | 'secretaria' | 'director_tecnico' | 'responsable_material' | 'arbitro' | 'entrenador' | 'deportista' | 'tutor'

const ROL_TEXTO: Record<RolInvitacion, string> = {
  admin: 'administrador/a',
  secretaria: 'secretario/a',
  director_tecnico: 'director/a técnico/a',
  responsable_material: 'responsable de material',
  arbitro: 'árbitro/a',
  entrenador: 'entrenador/a',
  deportista: 'deportista/a',
  tutor: 'tutor/a',
}

export async function enviarInvitacion(
  perfilId: string,
  email: string,
  nombre: string,
  rol: RolInvitacion = 'entrenador'
): Promise<void> {
  const token = await crearToken(perfilId, 'invitacion')
  const enlace = `${await origenActual()}/aceptar-invitacion?token=${token}`
  const rolTexto = ROL_TEXTO[rol]
  const club = await obtenerClubActual()
  const colores = await obtenerColoresEmail()
  const privacidad = await informacionBasicaPrivacidad(colores)
  const pie = pieEmail(colores)

  await crearTransportador().sendMail({
    from: remitente(club.nombre),
    to: email,
    subject: `Te han invitado a ${club.nombre}`,
    text: `Hola ${nombre},\n\nTe han dado de alta como ${rolTexto}. Para crear tu contraseña y entrar, abre este enlace (caduca en 7 días):\n\n${enlace}\n\n${privacidad.text}Si no esperabas este email, ignóralo.${pie.text}`,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
        <h2 style="color:${colores.primario}; margin:0 0 16px; font-size:18px;">Te han invitado a ${club.nombre}</h2>
        <p style="margin:0 0 16px; font-size:14px;">Hola ${nombre}, te han dado de alta como ${rolTexto}. Para crear tu contraseña y entrar, abre este enlace (caduca en 7 días):</p>
        <p style="margin:0 0 16px;"><a href="${enlace}" style="color:${colores.primario};">${enlace}</a></p>
        ${privacidad.html}
        <p style="margin:0; font-size:13px; color:${colores.textoSecundario};">Si no esperabas este email, ignóralo.</p>
      </div>
      ${pie.html}
    `,
  })
}

/**
 * Primera capa de la política de privacidad vigente + enlace a la segunda
 * (feature #577, art. 13 RGPD): se informa en el momento de recoger los
 * datos, antes de que la persona entre en la app. Sale del texto versionado
 * (`extraerPrimeraCapa`), no de una copia en este archivo. Si el club aún no
 * tiene política publicada, el email sale sin el bloque, como antes.
 */
async function informacionBasicaPrivacidad(colores: ColoresEmail): Promise<{ text: string; html: string }> {
  const texto = await obtenerTextoLegalVigente('privacidad')
  if (!texto) return { text: '', html: '' }

  const filas = extraerPrimeraCapa(texto.contenido)
  const enlace = `${await origenActual()}/privacidad`

  return {
    text:
      'Información básica sobre protección de datos\n\n' +
      filas.map((fila) => `${fila.etiqueta}: ${fila.valor}`).join('\n') +
      `\n\nMás información: ${enlace}\n\n`,
    html: `
        <h3 style="margin:24px 0 8px; font-size:14px; color:${colores.texto};">Información básica sobre protección de datos</h3>
        <table style="border-collapse:collapse; margin:0 0 8px; font-size:12px; color:${colores.texto};">
          ${filas
            .map(
              (fila) =>
                `<tr><td style="padding:4px 8px 4px 0; vertical-align:top; font-weight:bold; white-space:nowrap;">${fila.etiqueta}</td><td style="padding:4px 0; vertical-align:top;">${fila.valor}</td></tr>`,
            )
            .join('')}
        </table>
        <p style="margin:0 0 16px; font-size:12px;">Más información en la <a href="${enlace}" style="color:${colores.primario};">política de privacidad</a>.</p>`,
  }
}
