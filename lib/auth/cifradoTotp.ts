import 'server-only'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

/**
 * Cifrado del secreto TOTP de cada cuenta (techdebt #1056): AES-256-GCM con
 * la clave `TOTP_CLAVE_CIFRADO` del club (64 caracteres hexadecimales, una
 * por club, solo en el servidor). Con la base sola (una copia de seguridad,
 * un volcado) no se pueden generar códigos. El texto guardado lleva la
 * versión delante («v1:iv:etiqueta:cifrado», en base64) para poder cambiar
 * de clave o de algoritmo más adelante sin perder los secretos ya guardados.
 */

const VERSION = 'v1'
const ERROR_SIN_CLAVE = 'La verificación en dos pasos no está configurada en el servidor. Avisa a quien mantiene la aplicación.'

function clave(): Buffer {
  const hex = process.env.TOTP_CLAVE_CIFRADO?.trim() ?? ''
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new ErrorDeNegocio(ERROR_SIN_CLAVE)
  return Buffer.from(hex, 'hex')
}

export function cifrarSecretoTotp(secreto: string): string {
  const iv = randomBytes(12)
  const cifrador = createCipheriv('aes-256-gcm', clave(), iv)
  const cifrado = Buffer.concat([cifrador.update(secreto, 'utf8'), cifrador.final()])
  return [VERSION, iv.toString('base64'), cifrador.getAuthTag().toString('base64'), cifrado.toString('base64')].join(':')
}

/** El secreto en claro; lanza si el texto no es de esta clave o está manipulado (GCM lo detecta). */
export function descifrarSecretoTotp(guardado: string): string {
  const [version, iv, etiqueta, cifrado] = guardado.split(':')
  if (version !== VERSION || !iv || !etiqueta || !cifrado) throw new ErrorDeNegocio(ERROR_SIN_CLAVE)
  const descifrador = createDecipheriv('aes-256-gcm', clave(), Buffer.from(iv, 'base64'))
  descifrador.setAuthTag(Buffer.from(etiqueta, 'base64'))
  return Buffer.concat([descifrador.update(Buffer.from(cifrado, 'base64')), descifrador.final()]).toString('utf8')
}
