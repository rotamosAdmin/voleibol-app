import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { ipYUserAgentActuales } from '@/lib/origenPeticion'
import { ROLES_DE_ADMINISTRACION } from './permisos'
import { claveLogin, loginBloqueado, registrarFalloLogin } from './limiteIntentos'
import { cifrarSecretoTotp, descifrarSecretoTotp } from './cifradoTotp'
import {
  esCodigoTotp,
  generarCodigosRecuperacion,
  generarSecretoTotp,
  hashCodigoRecuperacion,
  normalizarCodigo,
  pasoDelCodigo,
} from './totp'

/**
 * Verificación en dos pasos (TOTP) de una cuenta (techdebt #1056), sobre las
 * columnas `totp_*` de `credenciales_usuario`: solo el camino de sistema
 * (techdebt #1041), así que estas funciones reciben el `client` de
 * `conTransaccionSistema`, salvo `personasConSegundoFactor`.
 *
 * - `totp_secreto_cifrado`: el secreto, cifrado (`lib/auth/cifradoTotp.ts`).
 *   Con `totp_activado_en` NULL es un alta empezada y sin confirmar.
 * - `totp_ultimo_paso`: el paso de 30 segundos del último código aceptado;
 *   ese código y los anteriores ya no valen (nadie reutiliza uno visto).
 * - `totp_codigos_recuperacion`: hashes de los códigos de recuperación que
 *   quedan; cada uno se borra al usarse.
 *
 * Es obligatoria para los roles que entran en Administración
 * (`ROLES_DE_ADMINISTRACION`) y opcional para el resto. Cuenta también
 * entrando con Google.
 */

export type EstadoSegundoFactor = { activo: boolean; obligatorio: boolean; codigosRestantes: number }

const QUITAR_SEGUNDO_FACTOR = `totp_secreto_cifrado = null, totp_activado_en = null, totp_ultimo_paso = null, totp_codigos_recuperacion = '{}'`

export async function estadoSegundoFactor(client: PoolClient, usuarioId: string): Promise<EstadoSegundoFactor> {
  const { rows } = await client.query<{ activo: boolean; obligatorio: boolean; codigos_restantes: number }>(
    `select c.totp_activado_en is not null as activo,
            coalesce(cardinality(c.totp_codigos_recuperacion), 0) as codigos_restantes,
            exists (select 1 from persona_roles pr where pr.persona_id = u.persona_id and pr.rol = any($2::text[])) as obligatorio
       from usuarios u
       left join credenciales_usuario c on c.usuario_id = u.id
      where u.id = $1`,
    [usuarioId, ROLES_DE_ADMINISTRACION]
  )
  const fila = rows[0]
  return { activo: fila?.activo ?? false, obligatorio: fila?.obligatorio ?? false, codigosRestantes: fila?.codigos_restantes ?? 0 }
}

/** Rol de gestión sin la verificación activada: `proxy.ts` no le deja salir de /configurar-verificacion. */
export async function debeConfigurarSegundoFactor(client: PoolClient, usuarioId: string): Promise<boolean> {
  const estado = await estadoSegundoFactor(client, usuarioId)
  return estado.obligatorio && !estado.activo
}

/**
 * Empieza (o vuelve a empezar) el alta: guarda un secreto nuevo sin activar
 * y lo devuelve en claro para el QR. `null` si la cuenta ya la tiene activa:
 * para cambiar de móvil se desactiva antes.
 */
export async function prepararAltaSegundoFactor(client: PoolClient, usuarioId: string): Promise<string | null> {
  const secreto = generarSecretoTotp()
  const { rows } = await client.query(
    `insert into credenciales_usuario (usuario_id, totp_secreto_cifrado) values ($1, $2)
     on conflict (usuario_id) do update
       set totp_secreto_cifrado = excluded.totp_secreto_cifrado, totp_ultimo_paso = null, totp_codigos_recuperacion = '{}'
       where credenciales_usuario.totp_activado_en is null
     returning usuario_id`,
    [usuarioId, cifrarSecretoTotp(secreto)]
  )
  return rows.length > 0 ? secreto : null
}

/**
 * Confirma el alta con el primer código de la app: la activa y devuelve los
 * códigos de recuperación en claro, que solo se enseñan ahora. `null` si el
 * código no vale o no hay ningún alta empezada.
 */
export async function confirmarAltaSegundoFactor(client: PoolClient, usuarioId: string, codigo: string): Promise<string[] | null> {
  const { rows } = await client.query<{ totp_secreto_cifrado: string }>(
    'select totp_secreto_cifrado from credenciales_usuario where usuario_id = $1 and totp_activado_en is null and totp_secreto_cifrado is not null',
    [usuarioId]
  )
  if (!rows[0]) return null
  const paso = pasoDelCodigo(descifrarSecretoTotp(rows[0].totp_secreto_cifrado), normalizarCodigo(codigo))
  if (paso === null) return null

  const codigos = generarCodigosRecuperacion()
  const { rowCount } = await client.query(
    `update credenciales_usuario
        set totp_activado_en = now(), totp_ultimo_paso = $2, totp_codigos_recuperacion = $3
      where usuario_id = $1 and totp_activado_en is null`,
    [usuarioId, paso, codigos.map(hashCodigoRecuperacion)]
  )
  return rowCount ? codigos : null
}

/**
 * Comprueba un código de la cuenta, de la app (6 cifras) o de recuperación,
 * y lo gasta: el mismo código de la app no vale dos veces, y un código de
 * recuperación desaparece. Cada `update` solo pasa si sigue valiendo, así que
 * dos peticiones a la vez con el mismo código no pasan las dos.
 */
export async function comprobarCodigoSegundoFactor(client: PoolClient, usuarioId: string, codigoEscrito: string): Promise<boolean> {
  const codigo = normalizarCodigo(codigoEscrito)
  if (esCodigoTotp(codigo)) {
    const { rows } = await client.query<{ totp_secreto_cifrado: string }>(
      'select totp_secreto_cifrado from credenciales_usuario where usuario_id = $1 and totp_activado_en is not null',
      [usuarioId]
    )
    if (!rows[0]) return false
    const paso = pasoDelCodigo(descifrarSecretoTotp(rows[0].totp_secreto_cifrado), codigo)
    if (paso === null) return false
    const { rowCount } = await client.query(
      `update credenciales_usuario set totp_ultimo_paso = $2
        where usuario_id = $1 and totp_activado_en is not null and (totp_ultimo_paso is null or totp_ultimo_paso < $2)`,
      [usuarioId, paso]
    )
    return rowCount === 1
  }

  const { rowCount } = await client.query(
    `update credenciales_usuario set totp_codigos_recuperacion = array_remove(totp_codigos_recuperacion, $2)
      where usuario_id = $1 and totp_activado_en is not null and $2 = any(totp_codigos_recuperacion)`,
    [usuarioId, hashCodigoRecuperacion(codigo)]
  )
  return rowCount === 1
}

/**
 * `comprobarCodigoSegundoFactor` con el límite de intentos del login
 * (`lib/auth/limiteIntentos.ts`): los fallos cuentan para la misma cuenta y
 * la misma IP que las contraseñas incorrectas, así que 6 cifras no se pueden
 * probar en bucle ni en el login ni desde una sesión robada. `false` si el
 * código no vale o la cuenta o la IP están bloqueadas.
 */
export async function comprobarCodigoConLimite(usuarioId: string, codigo: string): Promise<boolean> {
  const clave = claveLogin(usuarioId, '')
  const { ip } = await ipYUserAgentActuales()
  if (await loginBloqueado(clave, ip)) return false

  const valido = await conTransaccionSistema((client) => comprobarCodigoSegundoFactor(client, usuarioId, codigo))
  if (!valido) await registrarFalloLogin(clave, ip, usuarioId)
  return valido
}

/** Códigos de recuperación nuevos (los anteriores dejan de valer); `null` sin la verificación activa. */
export async function regenerarCodigosRecuperacion(client: PoolClient, usuarioId: string): Promise<string[] | null> {
  const codigos = generarCodigosRecuperacion()
  const { rowCount } = await client.query(
    'update credenciales_usuario set totp_codigos_recuperacion = $2 where usuario_id = $1 and totp_activado_en is not null',
    [usuarioId, codigos.map(hashCodigoRecuperacion)]
  )
  return rowCount ? codigos : null
}

/** Quita la verificación de la propia cuenta (también un alta a medias). */
export async function desactivarSegundoFactor(client: PoolClient, usuarioId: string): Promise<void> {
  await client.query(`update credenciales_usuario set ${QUITAR_SEGUNDO_FACTOR} where usuario_id = $1`, [usuarioId])
}

/**
 * De `personaIds`, las que tienen la verificación activa, con el `client`
 * de quien gestiona personas (`estado_credenciales_usuario()` solo responde
 * por su club): para enseñar «Quitar verificación en dos pasos».
 */
export async function personasConSegundoFactor(client: PoolClient, personaIds: string[]): Promise<Set<string>> {
  if (personaIds.length === 0) return new Set()
  const { rows } = await client.query<{ persona_id: string }>(
    `select u.persona_id from usuarios u cross join lateral estado_credenciales_usuario(u.id) cr
      where u.persona_id = any($1::uuid[]) and cr.tiene_segundo_factor`,
    [personaIds]
  )
  return new Set(rows.map((fila) => fila.persona_id))
}
