// Política de contraseñas elegidas por la persona (techdebt #890): la misma
// comprobación en el servidor (acciones que fijan la contraseña) y en los
// formularios, para que el navegador avise antes de enviar. Sin
// dependencias de servidor: lo importan componentes cliente.
//
// Mínimo de NIST SP 800-63B. El máximo limita el coste de scrypt ante una
// contraseña enorme enviada a propósito.
export const LONGITUD_MINIMA_CONTRASENA = 8
export const LONGITUD_MAXIMA_CONTRASENA = 128

/** Mensaje de error si `contrasena` no cumple la política; null si la cumple. */
export function validarContrasenaNueva(contrasena: unknown): string | null {
  if (typeof contrasena !== 'string' || contrasena.length < LONGITUD_MINIMA_CONTRASENA) {
    return `La contraseña debe tener al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres.`
  }
  if (contrasena.length > LONGITUD_MAXIMA_CONTRASENA) {
    return `La contraseña no puede tener más de ${LONGITUD_MAXIMA_CONTRASENA} caracteres.`
  }
  return null
}
