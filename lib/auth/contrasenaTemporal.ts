import { randomInt } from 'node:crypto'

// Sin caracteres que se confunden al dictarla o copiarla a mano (0/O, 1/l/I).
const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const LONGITUD = 12

/**
 * Contraseña temporal aleatoria criptográficamente segura (feature #646):
 * la genera el admin para una cuenta sin email a la que enviar un enlace, y
 * se guarda con `debe_cambiar_contrasena = true` — deja de valer cuando la
 * persona fija la suya en el primer acceso. ~70 bits de entropía.
 */
export function generarContrasenaTemporal(): string {
  let contrasena = ''
  for (let i = 0; i < LONGITUD; i++) contrasena += ALFABETO[randomInt(ALFABETO.length)]
  return contrasena
}
