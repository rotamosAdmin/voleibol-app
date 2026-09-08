import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

// Formato de almacenamiento: "salt:hash", ambos en hexadecimal. El keylen de
// scrypt se deriva de la longitud del hash guardado (en vez de una
// constante) para que verificarContrasena() siga funcionando si en el
// futuro cambia KEYLEN_BYTES.
const KEYLEN_BYTES = 64

export function hashContrasena(plano: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(plano, salt, KEYLEN_BYTES).toString('hex')
  return `${salt}:${hash}`
}

export function verificarContrasena(plano: string, hashAlmacenado: string): boolean {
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
    const hashCalculado = scryptSync(plano, salt, hashGuardadoBuffer.length)
    if (hashCalculado.length !== hashGuardadoBuffer.length) return false
    return timingSafeEqual(hashCalculado, hashGuardadoBuffer)
  } catch {
    return false
  }
}
