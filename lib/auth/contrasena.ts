import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

// scrypt asíncrono: el síncrono bloquearía el hilo de Node durante cada
// hash, frenando todas las peticiones que atiende la instancia a la vez.
const scryptAsync = promisify(scrypt) as (plano: string, salt: string, keylen: number) => Promise<Buffer>

// Formato de almacenamiento: "salt:hash", ambos en hexadecimal. El keylen de
// scrypt se deriva de la longitud del hash guardado (en vez de una
// constante) para que verificarContrasena() siga funcionando si en el
// futuro cambia KEYLEN_BYTES.
const KEYLEN_BYTES = 64

export async function hashContrasena(plano: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const hash = (await scryptAsync(plano, salt, KEYLEN_BYTES)).toString('hex')
  return `${salt}:${hash}`
}

export async function verificarContrasena(plano: string, hashAlmacenado: string): Promise<boolean> {
  const separador = hashAlmacenado.indexOf(':')
  if (separador === -1) return false

  const salt = hashAlmacenado.slice(0, separador)
  const hashGuardado = hashAlmacenado.slice(separador + 1)
  if (!salt || !hashGuardado) return false
  // Buffer.from(..., 'hex') no lanza con texto no-hex: se detiene en el
  // primer carácter inválido y devuelve lo ya parseado (p. ej. longitud 0
  // para "zzzz"), lo que dejaría comparar dos buffers vacíos como iguales.
  if (!/^[0-9a-f]+$/i.test(hashGuardado) || hashGuardado.length % 2 !== 0) return false

  try {
    const hashGuardadoBuffer = Buffer.from(hashGuardado, 'hex')
    const hashCalculado = await scryptAsync(plano, salt, hashGuardadoBuffer.length)
    if (hashCalculado.length !== hashGuardadoBuffer.length) return false
    return timingSafeEqual(hashCalculado, hashGuardadoBuffer)
  } catch {
    return false
  }
}
