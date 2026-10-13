import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { origenActual } from '@/lib/origenPeticion'
import { crearTransportador, remitente } from '@/lib/email/transportador'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail } from '@/lib/email/coloresEmail'
import { pieEmail } from '@/lib/email/pieEmail'
import {
  MARCADOR_SOLICITUD_RESTABLECIMIENTO,
  condicionSolicitudRestablecimiento,
} from '@/lib/operaciones/solicitudRestablecimiento'
import { crearToken } from './tokens'

type CuentaRecuperable = {
  personaId: string
  usuarioId: string
  nombre: string
  username: string | null
  emailLogin: string | null
  emailContacto: string | null
  emailsTutores: string[]
}

/**
 * A quién va el enlace de recuperación de una cuenta (feature #646), en este
 * orden: su email de login; si no tiene, su email de contacto
 * (`personas.email`); si tampoco, todos los tutores activos de sus familias
 * que tengan email (de login o, si no, de contacto). Vacío = ninguna vía: el
 * club la atiende a mano desde Operaciones.
 */
export type DestinoRecuperacion = { tipo: 'propio' | 'tutores'; emails: string[] }

function destinoDe(cuenta: CuentaRecuperable): DestinoRecuperacion | null {
  if (cuenta.emailLogin) return { tipo: 'propio', emails: [cuenta.emailLogin] }
  if (cuenta.emailContacto) return { tipo: 'propio', emails: [cuenta.emailContacto] }
  if (cuenta.emailsTutores.length > 0) return { tipo: 'tutores', emails: cuenta.emailsTutores }
  return null
}

async function cuentasRecuperables(client: PoolClient, personaIds: string[]): Promise<CuentaRecuperable[]> {
  const { rows } = await client.query<{
    persona_id: string
    usuario_id: string
    nombre: string
    username: string | null
    email_login: string | null
    email_contacto: string | null
    emails_tutores: string[]
  }>(
    `select p.id as persona_id, u.id as usuario_id, p.nombre, u.username,
            u.email as email_login, p.email as email_contacto,
            coalesce((
              select array_agg(distinct coalesce(tu.email, tp.email))
                from familiares_deportista fd
                join familias f on f.id = fd.familia_id and f.activo
                join familia_tutores ft on ft.familia_id = fd.familia_id and ft.persona_id <> p.id
                join personas tp on tp.id = ft.persona_id and tp.fecha_baja is null
                left join usuarios tu on tu.persona_id = tp.id
               where fd.persona_deportista_id = p.id
                 and coalesce(tu.email, tp.email) is not null
                 and (tu.id is null or tu.activo)
            ), '{}') as emails_tutores
       from personas p
       join usuarios u on u.persona_id = p.id
      where p.id = any($1::uuid[])`,
    [personaIds]
  )
  return rows.map((f) => ({
    personaId: f.persona_id,
    usuarioId: f.usuario_id,
    nombre: f.nombre,
    username: f.username,
    emailLogin: f.email_login,
    emailContacto: f.email_contacto,
    emailsTutores: f.emails_tutores,
  }))
}

/**
 * Qué personas de `personaIds` tienen algún email al que enviar el enlace
 * (feature #646) — para que la llave de Admin › Personas sepa de antemano
 * si enviará el enlace o generará una contraseña temporal.
 */
export async function personasConEmailDeRecuperacion(client: PoolClient, personaIds: string[]): Promise<Set<string>> {
  if (personaIds.length === 0) return new Set()
  const cuentas = await cuentasRecuperables(client, personaIds)
  return new Set(cuentas.filter((c) => destinoDe(c) !== null).map((c) => c.personaId))
}

/**
 * Genera un token de recuperación (`crearToken`, tipo `recuperacion`) para
 * la cuenta de `personaId` y envía el enlace a su destino
 * (`DestinoRecuperacion`) — un correo por dirección, para que los tutores
 * no vean el email de los demás. Devuelve false, sin enviar nada, si la
 * persona no tiene cuenta o no tiene ningún email al que enviarlo.
 *
 * Compartida por `solicitarRecuperacion()` (lib/actions/auth.ts, que
 * comprueba antes el bloqueo del perfil) y
 * `enviarEnlaceRestablecerContrasenaPersona()` (app/admin/personas/actions.ts).
 */
export async function enviarEnlaceRecuperacion(personaId: string): Promise<boolean> {
  const cuenta = (await conTransaccionSistema((client) => cuentasRecuperables(client, [personaId])))[0]
  const destino = cuenta ? destinoDe(cuenta) : null
  if (!cuenta || !destino) return false

  const token = await crearToken(cuenta.usuarioId, 'recuperacion')
  const enlace = `${await origenActual()}/restablecer-contrasena?token=${token}`
  const club = await obtenerClubActual()
  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const usuario = cuenta.username ? ` (usuario ${cuenta.username})` : ''
  const deQuien = destino.tipo === 'tutores' ? `de la cuenta de ${cuenta.nombre}${usuario}` : `de tu cuenta${usuario}`
  const transportador = crearTransportador()

  for (const email of destino.emails) {
    await transportador.sendMail({
      from: remitente(club.nombre),
      to: email,
      subject: 'Restablece tu contraseña',
      text: `Para crear una nueva contraseña ${deQuien}, abre este enlace (caduca en 1 hora):\n\n${enlace}\n\nSi nadie ha solicitado esto, ignora este email.${pie.text}`,
      html: `
      <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
        <h2 style="color:${colores.primario}; margin:0 0 16px; font-size:18px;">Restablece tu contraseña</h2>
        <p style="margin:0 0 16px; font-size:14px;">Para crear una nueva contraseña ${escaparHtml(deQuien)}, abre este enlace (caduca en 1 hora):</p>
        <p style="margin:0 0 16px;"><a href="${enlace}" style="color:${colores.primario};">${enlace}</a></p>
        <p style="margin:0; font-size:13px; color:${colores.textoSecundario};">Si nadie ha solicitado esto, ignora este email.</p>
      </div>
      ${pie.html}
    `,
    })
  }
  return true
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Atiende una petición de recuperación de una cuenta sin ningún email
 * (feature #646): deja una solicitud en Operaciones (Administración) para
 * que el club genere una contraseña temporal. No se duplica mientras haya
 * una abierta para la misma persona. Sin usuario de sesión: la crea el
 * sistema (precedente: `registrarPaginaHuerfana`).
 */
export async function registrarSolicitudRestablecimiento(personaId: string): Promise<void> {
  await conTransaccionSistema(async (client) => {
    await client.query(
      `insert into operaciones (tipo, area_responsable, persona_id, descripcion)
       select 'solicitud', 'Administración', p.id,
              $2 || ' de ' || p.nombre || coalesce(' (usuario ' || u.username || ')', '')
                 || ': la cuenta no tiene ningún email al que enviar el enlace. Genera una contraseña temporal y házsela llegar.'
         from personas p
         join usuarios u on u.persona_id = p.id
        where p.id = $1
          and not exists (select 1 from operaciones o
                           where o.persona_id = p.id and o.estado = 'abierta'
                             and ${condicionSolicitudRestablecimiento('o')})`,
      [personaId, MARCADOR_SOLICITUD_RESTABLECIMIENTO]
    )
  })
}
