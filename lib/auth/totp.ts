import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { hashToken } from './tokenHash'

/**
 * Códigos de un solo uso por tiempo (TOTP, RFC 6238) de la verificación en
 * dos pasos (techdebt #1056): los de Google Authenticator y similares. Los
 * parámetros son los que todas esas apps entienden sin configurar nada:
 * HMAC-SHA1, 6 cifras y pasos de 30 segundos. Sin base de datos ni secretos
 * de servidor: eso vive en `lib/auth/segundoFactor.ts`.
 */

const DIGITOS = 6
export const PASO_SEGUNDOS = 30
/** Pasos de margen a cada lado del actual: el reloj del móvil puede ir un poco desviado. */
const MARGEN_PASOS = 1
const BYTES_SECRETO = 20

export const NUMERO_CODIGOS_RECUPERACION = 10

const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32(datos: Buffer): string {
  let bits = 0
  let valor = 0
  let salida = ''
  for (const byte of datos) {
    valor = (valor << 8) | byte
    bits += 8
    while (bits >= 5) {
      salida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) salida += ALFABETO_BASE32[(valor << (5 - bits)) & 31]
  return salida
}

export function desdeBase32(texto: string): Buffer {
  const limpio = texto.toUpperCase().replace(/[\s=]/g, '')
  let bits = 0
  let valor = 0
  const bytes: number[] = []
  for (const caracter of limpio) {
    const indice = ALFABETO_BASE32.indexOf(caracter)
    if (indice < 0) throw new Error('Secreto TOTP con caracteres fuera de base32')
    valor = (valor << 5) | indice
    bits += 5
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/** Secreto nuevo, en base32 (lo que se escribe a mano en la app si no se puede leer el QR). */
export function generarSecretoTotp(): string {
  return base32(randomBytes(BYTES_SECRETO))
}

/** Número de paso de 30 segundos de un instante. */
export function pasoDe(instanteMs: number): number {
  return Math.floor(instanteMs / 1000 / PASO_SEGUNDOS)
}

/** El código de 6 cifras de `secreto` (base32) en el paso `paso` (HOTP, RFC 4226). */
export function codigoTotp(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8)
  contador.writeBigUInt64BE(BigInt(paso))
  const hmac = createHmac('sha1', desdeBase32(secreto)).update(contador).digest()
  const desplazamiento = hmac[hmac.length - 1] & 0x0f
  const binario = hmac.readUInt32BE(desplazamiento) & 0x7fffffff
  return String(binario % 10 ** DIGITOS).padStart(DIGITOS, '0')
}

/**
 * El paso en el que `codigo` es válido para `secreto`, mirando el actual y
 * uno a cada lado; `null` si no vale en ninguno. Quien llama guarda el paso
 * para no aceptar dos veces el mismo código.
 */
export function pasoDelCodigo(secreto: string, codigo: string, instanteMs = Date.now()): number | null {
  if (!esCodigoTotp(codigo)) return null
  const actual = pasoDe(instanteMs)
  for (let paso = actual - MARGEN_PASOS; paso <= actual + MARGEN_PASOS; paso++) {
    if (timingSafeEqual(Buffer.from(codigoTotp(secreto, paso)), Buffer.from(codigo))) return paso
  }
  return null
}

/** Quita espacios y guiones: «123 456» o «abcde-fghij» tal como se escriben. */
export function normalizarCodigo(codigo: string): string {
  return codigo.replace(/[\s-]/g, '').toLowerCase()
}

/** Un código ya normalizado de la app (6 cifras); el resto se prueba como código de recuperación. */
export function esCodigoTotp(codigo: string): boolean {
  return new RegExp(`^\\d{${DIGITOS}}$`).test(codigo)
}

/**
 * Enlace `otpauth://` que lee la app del móvil desde el QR: el nombre del
 * club como emisor y la cuenta (email o usuario) para distinguirla en la app.
 * Sin `algorithm`, `digits` ni `period`: los nuestros son los valores por
 * defecto, y cada carácter de más hace el QR más denso y más difícil de leer
 * en una pantalla. Espacios como `%20` (con `+`, algunas apps los enseñan).
 */
export function uriOtpauth(secreto: string, emisor: string, cuenta: string): string {
  const etiqueta = `${encodeURIComponent(emisor)}:${encodeURIComponent(cuenta)}`
  return `otpauth://totp/${etiqueta}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}`
}

/**
 * Códigos de recuperación de un solo uso, para entrar sin el móvil: 10
 * caracteres base32 (50 bits) en dos grupos, «abcde-fghij». Se enseñan una
 * vez; en la base solo queda su hash (`hashCodigoRecuperacion`).
 */
export function generarCodigosRecuperacion(): string[] {
  return Array.from({ length: NUMERO_CODIGOS_RECUPERACION }, () => {
    const codigo = base32(randomBytes(7)).slice(0, 10).toLowerCase()
    return `${codigo.slice(0, 5)}-${codigo.slice(5)}`
  })
}

/** Hash de un código de recuperación, escrito como sea (con o sin guion, en mayúsculas). */
export function hashCodigoRecuperacion(codigo: string): string {
  return hashToken(`recuperacion_totp:${normalizarCodigo(codigo)}`)
}
