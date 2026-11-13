import { conTransaccionSistema } from '@/lib/db/conTransaccion'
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
  'No se ha podido confirmar el correo. El enlace puede haber caducado o haberse usado ya — vuelve a pedir el cambio.'

export const ERROR_ENLACE_APROBACION_CAMBIO_EMAIL =
  'No se ha podido aprobar el cambio. El enlace puede haber caducado o haberse usado ya — vuelve a pedir el cambio.'

export const ERROR_SIN_CORREO_PARA_APROBAR_PROPIO =
  'Tu cuenta no tiene un correo al que enviar la aprobación del cambio: pide al club que lo cambie.'

export const ERROR_SIN_CORREO_PARA_APROBAR_OTRA =
  'Tu cuenta no tiene un correo al que enviarte la aprobación del cambio: pide a otra persona de administración que lo cambie.'

/**
 * Pide el cambio del correo de acceso de la cuenta `usuarioId` (features
 * #675 y #1084): no toca `usuarios.email`. Una sesión abierta no basta para
 * cambiarlo: primero lo aprueba el buzón de quien lo pide (`solicitanteId`,
 * la cuenta de la sesión) con el enlace de `/aprobar-cambio-email`, y después
 * lo confirma la dirección nueva (`aprobarCambioEmail` → `confirmarCambioEmail`).
 * Si es la propia cuenta, aprueba su correo actual; si es la de otra persona
 * (Admin › Personas), el de quien gestiona, porque esa persona puede haber
 * perdido el acceso a su buzón. Sin un correo válido en la cuenta que lo pide
 * no se puede pedir. La cuenta de Google vinculada (`google_id`) no depende
 * del email: se mantiene.
 *
 * Techdebt #1039: la cuenta que lo pide y cada dirección de destino admiten 3
 * solicitudes por hora (`admitirSolicitudCambioEmail`), y la respuesta no
 * distingue una dirección libre de una que ya tiene cuenta: eso se mira al
 * aprobar, y entonces no se envía nada a esa dirección y se contesta igual.
 */
export async function solicitarCambioEmail(solicitanteId: string, usuarioId: string, emailEscrito: string): Promise<ResultadoCambioEmail> {
  const emailNuevo = emailEscrito.trim()
  if (!esEmailValido(emailNuevo)) return { ok: false, error: ERROR_EMAIL_NO_VALIDO }
  const propia = solicitanteId === usuarioId

  // Como sistema: una cuenta solo ve su propio email (techdebt #1041).
  const cuentas = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; email: string | null; nombre: string }>(
      `select uc.id, uc.email, p.nombre
         from usuarios_completos uc join personas p on p.id = uc.persona_id
        where uc.id = any($1::uuid[])`,
      [[solicitanteId, usuarioId]]
    )
    return { solicitante: rows.find((f) => f.id === solicitanteId), afectada: rows.find((f) => f.id === usuarioId) }
  })
  if (!cuentas.afectada) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  if (cuentas.afectada.email?.toLowerCase() === emailNuevo.toLowerCase()) {
    return { ok: false, error: propia ? 'Ese ya es tu correo electrónico.' : 'Ese ya es su correo de acceso.' }
  }
  // Un email guardado antes del validador único no se usa como destinatario.
  const buzonAprobacion = cuentas.solicitante?.email
  if (!buzonAprobacion || !esEmailValido(buzonAprobacion)) {
    return { ok: false, error: propia ? ERROR_SIN_CORREO_PARA_APROBAR_PROPIO : ERROR_SIN_CORREO_PARA_APROBAR_OTRA }
  }
  if (!(await admitirSolicitudCambioEmail(solicitanteId, emailNuevo))) return { ok: false, error: ERROR_DEMASIADOS_CAMBIOS_EMAIL }

  const token = await crearTokenCambioEmail(usuarioId, emailNuevo, 'aprobacion_cambio_email')
  const enlace = `${await origenActual()}/aprobar-cambio-email?token=${token}`
  const club = await obtenerClubActual()
  const que = propia
    ? `Se ha pedido cambiar el correo de tu cuenta de ${club.nombre} a ${emailNuevo}.`
    : `Has pedido cambiar el correo de acceso de ${cuentas.afectada.nombre} en ${club.nombre} a ${emailNuevo}.`
  await enviarEmailCambio({
    para: buzonAprobacion,
    asunto: 'Aprueba el cambio de correo',
    parrafos: [
      que,
      'Si has sido tú, apruébalo con este enlace (caduca en 24 horas). Después habrá que confirmarlo desde la dirección nueva.',
    ],
    enlace,
    nota: 'Si no has sido tú, no abras el enlace: alguien está usando tu sesión. Cierra las demás sesiones desde Mi cuenta y cambia tu contraseña.',
  })
  return { ok: true }
}

/**
 * Primer paso de un cambio de email pedido con `solicitarCambioEmail`
 * (feature #1084), desde el enlace de `/aprobar-cambio-email` — sin sesión:
 * basta el token, que solo ha podido llegar al buzón de quien lo pidió. Gasta
 * la aprobación y envía el enlace de confirmación a la dirección nueva, salvo
 * que ya la use otra cuenta: entonces no envía nada y contesta igual
 * (techdebt #1039). Una cuenta desactivada no avanza.
 */
export async function aprobarCambioEmail(token: string): Promise<ResultadoCambioEmail> {
  if (!token) return { ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL }

  const vigente = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query(
      `select 1 from tokens_credencial t join usuarios u on u.id = t.usuario_id and u.activo
        where t.token_hash = $1 and t.tipo = 'aprobacion_cambio_email' and t.usado_en is null and t.expira_en > now()`,
      [hashToken(token)]
    )
    return rows.length > 0
  })
  const aprobado = vigente ? await consumirTokenCambioEmail(token, 'aprobacion_cambio_email') : null
  if (!aprobado) return { ok: false, error: ERROR_ENLACE_APROBACION_CAMBIO_EMAIL }

  // Igualdad exacta sin mayúsculas, nunca `ilike` (bugfix #651).
  const enUso = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query('select 1 from usuarios_completos where lower(email) = lower($1) and id <> $2', [
      aprobado.emailNuevo,
      aprobado.usuarioId,
    ])
    return rows.length > 0
  })
  if (enUso) return { ok: true }

  const confirmacion = await crearTokenCambioEmail(aprobado.usuarioId, aprobado.emailNuevo, 'cambio_email')
  const enlace = `${await origenActual()}/confirmar-email?token=${confirmacion}`
  const club = await obtenerClubActual()
  await enviarEmailCambio({
    para: aprobado.emailNuevo,
    asunto: 'Confirma tu nuevo correo',
    parrafos: [`Para usar este correo en tu cuenta de ${club.nombre}, abre este enlace y confírmalo (caduca en 24 horas):`],
    enlace,
    nota: 'Si no has pedido este cambio, ignora este email.',
  })
  return { ok: true }
}

/**
 * Último paso de un cambio de email (features #675 y #1084), desde el enlace
 * de `/confirmar-email` — sin sesión: basta el token, que solo ha podido
 * llegar a la dirección nueva después de aprobarlo quien lo pidió. El email
 * se escribe como sistema (una cuenta no actualiza su propia fila de
 * `usuarios`, techdebt #1041); el token, que también solo toca el camino de
 * sistema (techdebt #892), se gasta después: si el email lo ha cogido otra
 * cuenta entretanto, no se aplica nada y el enlace sigue sin usar. Una cuenta
 * desactivada no cambia de email. Al aplicarse se avisa a la dirección
 * anterior.
 */
export async function confirmarCambioEmail(token: string): Promise<ResultadoCambioEmail> {
  if (!token) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  const pendiente = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string; email_nuevo: string; email_anterior: string | null }>(
      `select t.usuario_id, t.email_nuevo, uc.email as email_anterior
         from tokens_credencial t
         join usuarios u on u.id = t.usuario_id and u.activo
         join usuarios_completos uc on uc.id = u.id
        where t.token_hash = $1 and t.tipo = 'cambio_email' and t.usado_en is null and t.expira_en > now()`,
      [hashToken(token)]
    )
    return rows[0] ?? null
  })
  if (!pendiente) return { ok: false, error: ERROR_ENLACE_CAMBIO_EMAIL }

  try {
    await conTransaccionSistema(async (client) => {
      await client.query('update usuarios set email = $1 where id = $2', [pendiente.email_nuevo, pendiente.usuario_id])
    })
  } catch (error) {
    if ((error as { constraint?: string }).constraint === 'usuarios_email_unico') {
      return { ok: false, error: 'Ese correo ya lo usa otra cuenta. Vuelve a pedir el cambio con otro distinto.' }
    }
    throw error
  }

  // Dos confirmaciones a la vez del mismo enlace escriben el mismo email: da
  // igual cuál de las dos lo gaste.
  await consumirTokenCambioEmail(token, 'cambio_email')

  const anterior = pendiente.email_anterior
  if (anterior && esEmailValido(anterior) && anterior.toLowerCase() !== pendiente.email_nuevo.toLowerCase()) {
    const club = await obtenerClubActual()
    await enviarEmailCambio({
      para: anterior,
      asunto: 'El correo de tu cuenta ha cambiado',
      parrafos: [`El correo de tu cuenta de ${club.nombre} ha cambiado a ${pendiente.email_nuevo}. Este ya no sirve para entrar.`],
      nota: 'Si no lo esperabas, avisa al club.',
    })
  }
  return { ok: true }
}

/** Los emails del cambio de correo: párrafos, el enlace si lo hay y una nota final. */
async function enviarEmailCambio(email: { para: string; asunto: string; parrafos: string[]; enlace?: string; nota: string }) {
  const club = await obtenerClubActual()
  const colores = await obtenerColoresEmail()
  const contenido = componerEmail({
    colores,
    titulo: email.asunto,
    texto: [...email.parrafos, ...(email.enlace ? [email.enlace] : []), email.nota].join('\n\n'),
    cuerpo: [
      ...email.parrafos.map((parrafo) => parrafoEmail(parrafo, '0 0 16px')),
      ...(email.enlace ? [enlaceEmail(colores, email.enlace)] : []),
      notaEmail(colores, email.nota),
    ].join('\n'),
  })
  await crearTransportador().sendMail({ from: remitente(club.nombre), to: email.para, subject: email.asunto, ...contenido })
}
