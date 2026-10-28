import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'
import { hashToken } from './tokenHash'

/**
 * Límite de intentos del login y de la recuperación de contraseña
 * (techdebt #654, auditoría de seguridad #650), sobre `intentos_acceso`.
 * Todo es camino de sistema: no hay usuario identificado.
 *
 * Login:
 * - Por cuenta: 5 fallos en 15 minutos la bloquean. El bloqueo es
 *   progresivo dentro de 24 horas (15 min, 1 hora, 24 horas) y el tercero
 *   genera la alerta `intentos_acceso_repetidos` en Operaciones, si la
 *   cuenta existe.
 * - Por IP: 20 fallos en 15 minutos, más alto que por cuenta para no
 *   bloquear a quien comparte conexión (pabellón, familia). Sin progresión.
 * - Los intentos que llegan ya bloqueados no cuentan: si contasen, un
 *   atacante podría alargar indefinidamente el bloqueo de una víctima.
 *
 * Recuperación: 3 solicitudes por email y 10 por IP en una hora.
 *
 * Cambio de email de una cuenta (techdebt #1039): 3 solicitudes por cuenta
 * y 3 por dirección de destino en una hora, para que nadie use la app para
 * llenar de correos un buzón ajeno ni para agotar el envío de Brevo.
 *
 * Solo se guardan hashes (sha256) de la cuenta y de la IP, y 24 horas: la
 * propia inserción borra las filas más antiguas (compliance/09).
 */

export const FALLOS_LOGIN_POR_CUENTA = 5
export const FALLOS_LOGIN_POR_IP = 20
export const VENTANA_FALLOS_LOGIN_MIN = 15
/** Duración del 1.º, 2.º y 3.º (o siguientes) bloqueo de una cuenta dentro de 24 horas. */
export const DURACION_BLOQUEOS_MIN = [15, 60, 24 * 60] as const
export const BLOQUEOS_PARA_ALERTA = 3

export const RECUPERACIONES_POR_EMAIL = 3
export const RECUPERACIONES_POR_IP = 10
const VENTANA_RECUPERACION_MIN = 60

export const CAMBIOS_EMAIL_POR_CUENTA = 3
export const CAMBIOS_EMAIL_POR_DESTINO = 3
const VENTANA_CAMBIO_EMAIL_MIN = 60

// Marcador fijo al principio de la descripción de la alerta, mismo criterio
// que detectarAlertasInvitacionNoAceptada (no hay columna de subtipo).
const MARCADOR_ALERTA = 'Intentos de acceso repetidos'
const AREA_RESPONSABLE = 'Administración'

function normalizar(valor: string): string {
  return valor.trim().toLowerCase()
}

/**
 * Clave de la cuenta en el login: su id si existe, para que el email y el
 * nombre de usuario de una misma cuenta compartan contador; si no, lo
 * escrito. Siempre se cuenta, exista o no la cuenta: si solo se bloqueasen
 * las existentes, el propio bloqueo revelaría cuáles existen.
 */
export function claveLogin(usuarioId: string | null, identificador: string): string {
  return hashToken(usuarioId ? `usuario:${usuarioId}` : `identificador:${normalizar(identificador)}`)
}

function hashIp(ip: string | null): string | null {
  return ip ? hashToken(`ip:${ip}`) : null
}

async function borrarCaducados(client: PoolClient): Promise<void> {
  await client.query(`delete from intentos_acceso where creado_en < now() - interval '1 day'`)
}

/** ¿Está bloqueado ahora el login de esta cuenta o de esta IP? */
export async function loginBloqueado(clave: string, ip: string | null): Promise<boolean> {
  const ipHash = hashIp(ip)
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ bloqueada: boolean }>(
      `select exists (
         select 1 from intentos_acceso
          where tipo = 'bloqueo_login' and identificador_hash = $1 and bloqueado_hasta > now()
       ) as bloqueada`,
      [clave]
    )
    if (rows[0].bloqueada) return true
    if (!ipHash) return false

    const { rows: porIp } = await client.query<{ fallos: number }>(
      `select count(*)::int as fallos from intentos_acceso
        where tipo = 'fallo_login' and ip_hash = $1 and creado_en > now() - make_interval(mins => $2)`,
      [ipHash, VENTANA_FALLOS_LOGIN_MIN]
    )
    return porIp[0].fallos >= FALLOS_LOGIN_POR_IP
  })
}

/**
 * Registra un fallo de login. Al llegar a `FALLOS_LOGIN_POR_CUENTA` fallos
 * en la ventana (contando solo los posteriores al último bloqueo, que ya
 * se "cobró" los anteriores), bloquea la cuenta; al tercer bloqueo en 24
 * horas de una cuenta existente, genera la alerta.
 */
export async function registrarFalloLogin(clave: string, ip: string | null, usuarioId: string | null): Promise<void> {
  await conTransaccionSistema(async (client) => {
    await borrarCaducados(client)
    await client.query(`insert into intentos_acceso (tipo, identificador_hash, ip_hash) values ('fallo_login', $1, $2)`, [
      clave,
      hashIp(ip),
    ])

    const { rows } = await client.query<{ fallos: number }>(
      `select count(*)::int as fallos from intentos_acceso f
        where f.tipo = 'fallo_login' and f.identificador_hash = $1
          and f.creado_en > now() - make_interval(mins => $2)
          and f.creado_en > coalesce(
                (select max(b.creado_en) from intentos_acceso b
                  where b.tipo = 'bloqueo_login' and b.identificador_hash = $1),
                '-infinity')`,
      [clave, VENTANA_FALLOS_LOGIN_MIN]
    )
    if (rows[0].fallos < FALLOS_LOGIN_POR_CUENTA) return

    // La duración depende de cuántos bloqueos lleva la cuenta en 24 horas y
    // se fija ahora: si se calculase al consultar, el tercero (24 horas) se
    // acortaría en cuanto el primero saliera de la ventana.
    const { rows: bloqueos } = await client.query<{ total: number }>(
      `select count(*)::int + 1 as total from intentos_acceso
        where tipo = 'bloqueo_login' and identificador_hash = $1 and creado_en > now() - interval '1 day'`,
      [clave]
    )
    const numero = bloqueos[0].total
    const duracionMin = DURACION_BLOQUEOS_MIN[Math.min(numero, DURACION_BLOQUEOS_MIN.length) - 1]
    // clock_timestamp(): el bloqueo debe quedar después del fallo que lo
    // provoca (now() es el mismo en toda la transacción), o ese fallo
    // seguiría contando para el siguiente bloqueo. La IP es la del fallo que
    // lo provoca; ningún recuento la usa en los bloqueos.
    await client.query(
      `insert into intentos_acceso (tipo, identificador_hash, ip_hash, creado_en, bloqueado_hasta)
       values ('bloqueo_login', $1, $2, clock_timestamp(), clock_timestamp() + make_interval(mins => $3))`,
      [clave, hashIp(ip), duracionMin]
    )
    if (usuarioId && numero === BLOQUEOS_PARA_ALERTA) {
      await crearAlertaIntentosRepetidos(client, usuarioId)
    }
  })
}

// El tercer bloqueo dura 24 horas, y con él caducan los anteriores: una
// cuenta atacada sin descanso genera como mucho una alerta al día.
async function crearAlertaIntentosRepetidos(client: PoolClient, usuarioId: string): Promise<void> {
  if (!(await alertaActiva(client, 'intentos_acceso_repetidos'))) return

  await client.query(
    `insert into operaciones (tipo, area_responsable, descripcion, persona_id)
     select 'alerta', $1, $2 || ': la cuenta de ' || p.nombre || ' se ha bloqueado ' || $3
              || ' veces en 24 horas por contraseñas incorrectas', p.id
       from usuarios u
       join personas p on p.id = u.persona_id
      where u.id = $4`,
    [AREA_RESPONSABLE, MARCADOR_ALERTA, BLOQUEOS_PARA_ALERTA, usuarioId]
  )
}

/**
 * Olvida los fallos y bloqueos de login de una cuenta: tras un login
 * correcto (solo los fallos — los bloqueos siguen contando para la
 * progresión) o al fijar una contraseña nueva con un enlace (todo: quien
 * tiene acceso al email de la cuenta es su dueña).
 */
export async function olvidarFallosLogin(usuarioId: string, tambienBloqueos: boolean): Promise<void> {
  const tipos = tambienBloqueos ? ['fallo_login', 'bloqueo_login'] : ['fallo_login']
  await conTransaccionSistema(async (client) => {
    await client.query('delete from intentos_acceso where identificador_hash = $1 and tipo = any($2::text[])', [
      claveLogin(usuarioId, ''),
      tipos,
    ])
  })
}

/**
 * Admite (y registra) una solicitud de recuperación, o la rechaza si el
 * email o la IP ya han llegado a su máximo en la última hora. Las
 * rechazadas no se registran, igual que los logins bloqueados.
 */
export async function admitirSolicitudRecuperacion(email: string, ip: string | null): Promise<boolean> {
  const clave = hashToken(`recuperacion:${normalizar(email)}`)
  const ipHash = hashIp(ip)

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ por_email: number; por_ip: number }>(
      `select count(*) filter (where identificador_hash = $1)::int as por_email,
              count(*) filter (where ip_hash = $2)::int as por_ip
         from intentos_acceso
        where tipo = 'recuperacion' and creado_en > now() - make_interval(mins => $3)
          and (identificador_hash = $1 or ip_hash = $2)`,
      [clave, ipHash, VENTANA_RECUPERACION_MIN]
    )
    if (rows[0].por_email >= RECUPERACIONES_POR_EMAIL || rows[0].por_ip >= RECUPERACIONES_POR_IP) return false

    await borrarCaducados(client)
    await client.query(`insert into intentos_acceso (tipo, identificador_hash, ip_hash) values ('recuperacion', $1, $2)`, [
      clave,
      ipHash,
    ])
    return true
  })
}

/**
 * Admite (y registra) una solicitud de cambio de email de `usuarioId` hacia
 * `emailDestino`, o la rechaza si la cuenta o la dirección ya han llegado a
 * su máximo en la última hora (techdebt #1039). Cuenta cada solicitud, la
 * dirección esté libre o no, para que el límite no distinga unas de otras.
 * Las rechazadas no se registran, igual que los logins bloqueados.
 */
export async function admitirSolicitudCambioEmail(usuarioId: string, emailDestino: string): Promise<boolean> {
  const cuenta = hashToken(`cambio_email:${usuarioId}`)
  const destino = hashToken(`cambio_email_destino:${normalizar(emailDestino)}`)

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ por_cuenta: number; por_destino: number }>(
      `select count(*) filter (where tipo = 'cambio_email')::int as por_cuenta,
              count(*) filter (where tipo = 'cambio_email_destino')::int as por_destino
         from intentos_acceso
        where creado_en > now() - make_interval(mins => $3)
          and ((tipo = 'cambio_email' and identificador_hash = $1)
            or (tipo = 'cambio_email_destino' and identificador_hash = $2))`,
      [cuenta, destino, VENTANA_CAMBIO_EMAIL_MIN]
    )
    if (rows[0].por_cuenta >= CAMBIOS_EMAIL_POR_CUENTA || rows[0].por_destino >= CAMBIOS_EMAIL_POR_DESTINO) return false

    await borrarCaducados(client)
    await client.query(
      `insert into intentos_acceso (tipo, identificador_hash) values ('cambio_email', $1), ('cambio_email_destino', $2)`,
      [cuenta, destino]
    )
    return true
  })
}
