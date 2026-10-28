import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador, remitente } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail } from '@/lib/email/coloresEmail'
import { componerEmail, enlaceEmail, notaEmail, parrafoEmail } from '@/lib/email/plantilla'
import { ERROR_EMAIL_NO_VALIDO, esEmailValido } from '@/lib/validacionEmail'
import { admitirSolicitudCambioEmail } from './limiteIntentos'
import { hashToken } from './tokenHash'
import { consumirTokenCambioEmail, crearTokenCambioEmail } from './tokens'

export type ResultadoCambioEmail = { ok: true } | { ok: false; error: string }

export const ERROR_DEMASIADOS_CAMBIOS_EMAIL =
  'Se han pedido demasiados cambios de correo en poco tiempo. Inténtalo de nuevo dentro de una hora.'

export const ERROR_ENLACE_CAMBIO_EMAIL =
  'No se ha podido confirmar el correo. El enlace puede haber caducado o haberse usado ya — vuelve a pedir el cambio desde Ajustes.'

/**
 * Pide el cambio del email de acceso de `usuarioId` (feature #675): no toca
 * `usuarios.email` — envía un enlace de confirmación a la dirección nueva
 * (`crearTokenCambioEmail`, 24 h) y avisa a la actual, si la hay, de que se
 * ha pedido el cambio. El cambio solo se aplica en `confirmarCambioEmail`.
 * La cuenta de Google vinculada (`google_id`) no depende del email: se
 * mantiene.
 *
 * Techdebt #1039: cada cuenta y cada dirección de destino admiten 3
 * solicitudes por hora (`admitirSolicitudCambioEmail`), y la respuesta no
 * distingue una dirección libre de una que ya tiene cuenta: en ese caso no
 * se envía nada y se contesta como si se hubiera enviado, para que nadie
 * pueda averiguar qué correos están registrados. Quien se equivoca de
 * dirección y no recibe el enlace lo vuelve a pedir; si el correo era de
 * otra cuenta, `confirmarCambioEmail` lo rechazaría igualmente.
 */
export async function solicitarCambioEmail(usuarioId: string, emailEscrito: string): Promise<ResultadoCambioEmail> {
  const emailNuevo = emailEscrito.trim()
  if (!esEmailValido(emailNuevo)) return { ok: false, error: ERROR_EMAIL_NO_VALIDO }

  const emailActual = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ email: string | null }>('select email from usuarios_completos where id = $1', [usuarioId])
    return rows[0]?.email ?? null
  }, usuarioId)
  // Como sistema: una cuenta solo ve su propio email (techdebt #1041). Igualdad
  // exacta sin mayúsculas, nunca `ilike` (bugfix #651).
  const enUso = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query('select 1 from usuarios_completos where lower(email) = lower($1) and id <> $2', [
      emailNuevo,
      usuarioId,
    ])
    return rows.length > 0
  })

  if (emailActual && emailActual.toLowerCase() === emailNuevo.toLowerCase()) {
    return { ok: false, error: 'Ese ya es tu correo electrónico.' }
  }
  if (!(await admitirSolicitudCambioEmail(usuarioId, emailNuevo))) return { ok: false, error: ERROR_DEMASIADOS_CAMBIOS_EMAIL }
  if (enUso) return { ok: true }

  const token = await crearTokenCambioEmail(usuarioId, emailNuevo)
  const enlace = `${await origenActual()}/confirmar-email?token=${token}`
  const club = await obtenerClubActual()
  const colores = await obtenerColoresEmail()
  const transportador = crearTransportador()

  const confirmacion = componerEmail({
    colores,
    titulo: 'Confirma tu nuevo correo',
    texto: `Para usar este correo en tu cuenta de ${club.nombre}, abre este enlace y confírmalo (caduca en 24 horas):\n\n${enlace}\n\nSi no has pedido este cambio, ignora este email.`,
    cuerpo: [
      parrafoEmail(`Para usar este correo en tu cuenta de ${club.nombre}, abre este enlace y confírmalo (caduca en 24 horas):`, '0 0 16px'),
      enlaceEmail(colores, enlace),
      notaEmail(colores, 'Si no has pedido este cambio, ignora este email.'),
    ].join('\n'),
  })
  await transportador.sendMail({
    from: remitente(club.nombre),
    to: emailNuevo,
    subject: 'Confirma tu nuevo correo',
    ...confirmacion,
  })

  // Un email guardado antes del validador único no se usa como destinatario.
  if (emailActual && esEmailValido(emailActual)) {
    const aviso = componerEmail({
      colores,
      titulo: 'Se ha pedido cambiar tu correo',
      texto: `Se ha pedido cambiar el correo de tu cuenta de ${club.nombre} a ${emailNuevo}. No cambiará hasta que se confirme desde esa dirección.\n\nSi no has sido tú, avisa al club.`,
      cuerpo: [
        parrafoEmail(`Se ha pedido cambiar el correo de tu cuenta de ${club.nombre} a ${emailNuevo}. No cambiará hasta que se confirme desde esa dirección.`, '0 0 16px'),
        notaEmail(colores, 'Si no has sido tú, avisa al club.'),
      ].join('\n'),
    })
    await transportador.sendMail({
      from: remitente(club.nombre),
      to: emailActual,
      subject: 'Se ha pedido cambiar tu correo',
      ...aviso,
    })
  }

  return { ok: true }
}

/**
 * Aplica un cambio de email pedido con `solicitarCambioEmail` (feature
 * #675), desde el enlace de `/confirmar-email` — sin sesión: basta el token,
 * que solo ha podido llegar a la dirección nueva. El email se escribe como
 * sistema (una cuenta no actualiza su propia fila de `usuarios`, techdebt
 * #1041); el token, que también solo toca el camino de sistema (techdebt
 * #892), se gasta después: si el email lo ha cogido otra cuenta entretanto, no
 * se aplica nada y el enlace sigue sin usar. Una cuenta desactivada no cambia
 * de email.
 */
export async function confirmarCambioEmail(token: string): Promise<ResultadoCambioEmail> {
  if (!token) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  const pendiente = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string; email_nuevo: string }>(
      `select t.usuario_id, t.email_nuevo
         from tokens_credencial t
         join usuarios u on u.id = t.usuario_id and u.activo
        where t.token_hash = $1 and t.tipo = 'cambio_email' and t.usado_en is null and t.expira_en > now()`,
      [hashToken(token)]
    )
    return rows[0] ?? null
  })
  if (!pendiente) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }
  const usuarioId = pendiente.usuario_id

  try {
    await conTransaccionSistema(async (client) => {
      await client.query('update usuarios set email = $1 where id = $2', [pendiente.email_nuevo, usuarioId])
    })
  } catch (error) {
    if ((error as { constraint?: string }).constraint === 'usuarios_email_unico') {
      return { ok: false, error: 'Ese correo ya lo usa otra cuenta. Vuelve a pedir el cambio con otro distinto.' }
    }
    throw error
  }

  // Dos confirmaciones a la vez del mismo enlace escriben el mismo email: da
  // igual cuál de las dos lo gaste.
  await consumirTokenCambioEmail(token)
  return { ok: true }
}
