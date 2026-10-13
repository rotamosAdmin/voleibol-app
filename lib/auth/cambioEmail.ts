import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador, remitente } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail } from '@/lib/email/coloresEmail'
import { pieEmail } from '@/lib/email/pieEmail'
import { hashToken } from './tokenHash'
import { consumirTokenCambioEmail, crearTokenCambioEmail } from './tokens'

export type ResultadoCambioEmail = { ok: true } | { ok: false; error: string }

const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const ERROR_ENLACE_CAMBIO_EMAIL =
  'No se ha podido confirmar el correo. El enlace puede haber caducado o haberse usado ya — vuelve a pedir el cambio desde Ajustes.'

/**
 * Pide el cambio del email de acceso de `usuarioId` (feature #675): no toca
 * `usuarios.email` — envía un enlace de confirmación a la dirección nueva
 * (`crearTokenCambioEmail`, 24 h) y avisa a la actual, si la hay, de que se
 * ha pedido el cambio. El cambio solo se aplica en `confirmarCambioEmail`.
 * La cuenta de Google vinculada (`google_id`) no depende del email: se
 * mantiene.
 */
export async function solicitarCambioEmail(usuarioId: string, emailEscrito: string): Promise<ResultadoCambioEmail> {
  const emailNuevo = emailEscrito.trim()
  if (!FORMATO_EMAIL.test(emailNuevo)) return { ok: false, error: 'Escribe un correo electrónico válido.' }

  const { emailActual, enUso } = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ email: string | null }>('select email from usuarios where id = $1', [usuarioId])
    // Igualdad exacta sin mayúsculas, nunca `ilike` (bugfix #651).
    const { rows: otras } = await client.query('select 1 from usuarios where lower(email) = lower($1) and id <> $2', [
      emailNuevo,
      usuarioId,
    ])
    return { emailActual: rows[0]?.email ?? null, enUso: otras.length > 0 }
  }, usuarioId)

  if (emailActual && emailActual.toLowerCase() === emailNuevo.toLowerCase()) {
    return { ok: false, error: 'Ese ya es tu correo electrónico.' }
  }
  if (enUso) return { ok: false, error: 'Ya existe otra cuenta con ese correo. Elige uno distinto.' }

  const token = await crearTokenCambioEmail(usuarioId, emailNuevo)
  const enlace = `${await origenActual()}/confirmar-email?token=${token}`
  const club = await obtenerClubActual()
  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const transportador = crearTransportador()

  await transportador.sendMail({
    from: remitente(club.nombre),
    to: emailNuevo,
    subject: 'Confirma tu nuevo correo',
    text: `Para usar este correo en tu cuenta de ${club.nombre}, abre este enlace y confírmalo (caduca en 24 horas):\n\n${enlace}\n\nSi no has pedido este cambio, ignora este email.${pie.text}`,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
        <h2 style="color:${colores.primario}; margin:0 0 16px; font-size:18px;">Confirma tu nuevo correo</h2>
        <p style="margin:0 0 16px; font-size:14px;">Para usar este correo en tu cuenta de ${escaparHtml(club.nombre)}, abre este enlace y confírmalo (caduca en 24 horas):</p>
        <p style="margin:0 0 16px;"><a href="${enlace}" style="color:${colores.primario};">${enlace}</a></p>
        <p style="margin:0; font-size:13px; color:${colores.textoSecundario};">Si no has pedido este cambio, ignora este email.</p>
      </div>
      ${pie.html}
    `,
  })

  if (emailActual) {
    await transportador.sendMail({
      from: remitente(club.nombre),
      to: emailActual,
      subject: 'Se ha pedido cambiar tu correo',
      text: `Se ha pedido cambiar el correo de tu cuenta de ${club.nombre} a ${emailNuevo}. No cambiará hasta que se confirme desde esa dirección.\n\nSi no has sido tú, avisa al club.${pie.text}`,
      html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
        <h2 style="color:${colores.primario}; margin:0 0 16px; font-size:18px;">Se ha pedido cambiar tu correo</h2>
        <p style="margin:0 0 16px; font-size:14px;">Se ha pedido cambiar el correo de tu cuenta de ${escaparHtml(club.nombre)} a ${escaparHtml(emailNuevo)}. No cambiará hasta que se confirme desde esa dirección.</p>
        <p style="margin:0; font-size:13px; color:${colores.textoSecundario};">Si no has sido tú, avisa al club.</p>
      </div>
      ${pie.html}
    `,
    })
  }

  return { ok: true }
}

/**
 * Aplica un cambio de email pedido con `solicitarCambioEmail` (feature
 * #675), desde el enlace de `/confirmar-email` — sin sesión: basta el token,
 * que solo ha podido llegar a la dirección nueva. Consumir el token y
 * escribir el email van en la misma transacción, como el propio usuario
 * (policy "Cada usuario actualiza su propia fila"): si el email lo ha cogido
 * otra cuenta entretanto, no se aplica nada. Una cuenta desactivada no
 * cambia de email.
 */
export async function confirmarCambioEmail(token: string): Promise<ResultadoCambioEmail> {
  if (!token) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  const usuarioId = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string }>(
      `select t.usuario_id
         from tokens_credencial t
         join usuarios u on u.id = t.usuario_id and u.activo
        where t.token_hash = $1 and t.tipo = 'cambio_email' and t.usado_en is null and t.expira_en > now()`,
      [hashToken(token)]
    )
    return rows[0]?.usuario_id ?? null
  })
  if (!usuarioId) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  try {
    return await conTransaccion(async (client) => {
      const consumido = await consumirTokenCambioEmail(client, token)
      if (!consumido || consumido.usuarioId !== usuarioId) return { ok: false as const, error: ERROR_ENLACE_CAMBIO_EMAIL }
      await client.query('update usuarios set email = $1 where id = $2', [consumido.emailNuevo, usuarioId])
      return { ok: true as const }
    }, usuarioId)
  } catch (error) {
    if ((error as { constraint?: string }).constraint === 'usuarios_email_unico') {
      return { ok: false, error: 'Ese correo ya lo usa otra cuenta. Vuelve a pedir el cambio con otro distinto.' }
    }
    throw error
  }
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
