import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { promisify } from 'node:util'

// scrypt asíncrono: el síncrono bloquearía el hilo de Node durante cada
// hash, frenando todas las peticiones que atiende la instancia a la vez.
const scryptAsync = promisify(scrypt) as (plano: string, salt: string, keylen: number, opciones: ScryptOptions) => Promise<Buffer>

type ParametrosScrypt = { N: number; r: number; p: number }

// Parámetros de los hashes nuevos (techdebt #1042): N = 2^17 de OWASP, unos
// 128 MB y medio segundo por hash. Van guardados en el propio hash, así que
// subirlos más adelante no rompe los existentes: `necesitaRehash` los detecta
// y el login los rehashea.
const PARAMETROS_ACTUALES: ParametrosScrypt = { N: 2 ** 17, r: 8, p: 1 }

// Los hashes "salt:hash" de antes de #1042 se calcularon con los parámetros
// por defecto de Node.
const PARAMETROS_FORMATO_ANTIGUO: ParametrosScrypt = { N: 2 ** 14, r: 8, p: 1 }

// El límite de memoria por defecto de Node (32 MB) no admite N = 2^17. Un
// hash guardado con parámetros que lo superen se rechaza en vez de calcularse.
const MEMORIA_MAXIMA = 256 * 1024 * 1024
const KEYLEN_BYTES = 64

const HEX = /^[0-9a-f]+$/i

// Formato: "scrypt$N$r$p$salt$hash" (salt y hash en hexadecimal). El keylen se
// deriva de la longitud del hash guardado, no de KEYLEN_BYTES.
export async function hashContrasena(plano: string): Promise<string> {
  const { N, r, p } = PARAMETROS_ACTUALES
  const salt = randomBytes(16).toString('hex')
  const hash = (await scryptAsync(plano, salt, KEYLEN_BYTES, { N, r, p, maxmem: MEMORIA_MAXIMA })).toString('hex')
  return `scrypt$${N}$${r}$${p}$${salt}$${hash}`
}

type HashLeido = { parametros: ParametrosScrypt; salt: string; hash: Buffer }

function esEnteroPositivo(valor: number): boolean {
  return Number.isSafeInteger(valor) && valor > 0
}

function leerHash(hashAlmacenado: string): HashLeido | null {
  let parametros: ParametrosScrypt
  let salt: string
  let hashHex: string

  if (hashAlmacenado.startsWith('scrypt$')) {
    const partes = hashAlmacenado.split('$')
    if (partes.length !== 6) return null
    const [N, r, p] = partes.slice(1, 4).map(Number)
    if (![N, r, p].every(esEnteroPositivo) || (N & (N - 1)) !== 0 || 128 * N * r > MEMORIA_MAXIMA) return null
    parametros = { N, r, p }
    salt = partes[4]
    hashHex = partes[5]
  } else {
    const separador = hashAlmacenado.indexOf(':')
    if (separador === -1) return null
    parametros = PARAMETROS_FORMATO_ANTIGUO
    salt = hashAlmacenado.slice(0, separador)
    hashHex = hashAlmacenado.slice(separador + 1)
  }

  // Buffer.from(..., 'hex') no lanza con texto no-hex: se detiene en el
  // primer carácter inválido y devuelve lo ya parseado (p. ej. longitud 0
  // para "zzzz"), lo que dejaría comparar dos buffers vacíos como iguales.
  if (!salt || !hashHex || !HEX.test(hashHex) || hashHex.length % 2 !== 0) return null
  return { parametros, salt, hash: Buffer.from(hashHex, 'hex') }
}

export async function verificarContrasena(plano: string, hashAlmacenado: string): Promise<boolean> {
  const leido = leerHash(hashAlmacenado)
  if (!leido) return false

  try {
    const hashCalculado = await scryptAsync(plano, leido.salt, leido.hash.length, { ...leido.parametros, maxmem: MEMORIA_MAXIMA })
    if (hashCalculado.length !== leido.hash.length) return false
    return timingSafeEqual(hashCalculado, leido.hash)
  } catch {
    return false
  }
}

/**
 * Si el hash guardado es de un formato o con parámetros más débiles que los
 * actuales: el login, que acaba de verificar la contraseña en claro, lo
 * sustituye por uno nuevo (techdebt #1042).
 */
export function necesitaRehash(hashAlmacenado: string): boolean {
  const leido = leerHash(hashAlmacenado)
  if (!leido) return false
  const { N, r, p } = leido.parametros
  return N < PARAMETROS_ACTUALES.N || r < PARAMETROS_ACTUALES.r || p < PARAMETROS_ACTUALES.p
}
