/**
 * Único criterio de email de la app: altas de cuentas, importación por CSV,
 * cambio de email, emails de contacto y de protección de datos, y los envíos.
 * Sin dependencias de servidor: lo usan también los formularios.
 *
 * Es una lista cerrada de lo que puede llevar una dirección, no una lista de
 * lo prohibido: un email con comillas, `;`, `,`, `<`, `>`, paréntesis, espacios
 * o saltos de línea tiene forma de dirección «doble» y el analizador de
 * direcciones de nodemailer puede entregarlo a otro buzón que el que se ve.
 * Lo legítimo (`+`, `'`, subdominios, letras con tilde) pasa.
 */

export const LONGITUD_MAXIMA_EMAIL = 254
const LONGITUD_MAXIMA_PARTE_LOCAL = 64

export const ERROR_EMAIL_NO_VALIDO = 'Escribe un correo electrónico válido.'

// Caracteres de la parte local (RFC 5322 «atext») más letras y dígitos de
// cualquier alfabeto, separados por puntos sueltos.
const RE_PARTE_LOCAL = /^[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+(\.[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+)*$/u
const RE_DOMINIO = /^[\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?(\.[\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?)+$/u

/** `true` si `email` (ya recortado) es una dirección con una sola `@` y sin caracteres de dirección «doble». */
export function esEmailValido(email: string): boolean {
  if (email.length > LONGITUD_MAXIMA_EMAIL) return false
  const partes = email.split('@')
  if (partes.length !== 2) return false
  const [local, dominio] = partes
  return local.length <= LONGITUD_MAXIMA_PARTE_LOCAL && RE_PARTE_LOCAL.test(local) && RE_DOMINIO.test(dominio)
}

export type ValidacionEmail = { ok: true; email: string | null } | { ok: false; error: string }

/**
 * Email opcional que llega de un formulario, de una petición o de un CSV:
 * recortado, `null` si viene vacío (o no es un texto) y error si no es válido.
 */
export function validarEmailOpcional(entrada: unknown): ValidacionEmail {
  const email = typeof entrada === 'string' ? entrada.trim() : ''
  if (email === '') return { ok: true, email: null }
  return esEmailValido(email) ? { ok: true, email } : { ok: false, error: ERROR_EMAIL_NO_VALIDO }
}

/** Solo las direcciones válidas: lo que ya estaba guardado antes del validador no llega a nodemailer. */
export function direccionesValidas(direcciones: string[]): string[] {
  return direcciones.filter(esEmailValido)
}
