import { createHash } from 'node:crypto'
import { validarContrasenaNueva } from './validarContrasena'

// Contraseñas filtradas (techdebt #1042, NIST SP 800-63B): al fijar una
// contraseña elegida por la persona se rechazan las que aparecen en
// filtraciones conocidas, consultando Have I Been Pwned con k-anonymity: solo
// sale del servidor el principio (5 caracteres) del SHA-1 de la contraseña, y
// con `Add-Padding` la respuesta tiene siempre un tamaño parecido. Si el
// servicio no responde a tiempo, se deja pasar: no bloquea a nadie.
const URL_RANGO = 'https://api.pwnedpasswords.com/range/'
const TIEMPO_MAXIMO_MS = 3000

export const ERROR_CONTRASENA_FILTRADA =
  'Esta contraseña aparece en filtraciones de datos conocidas y es fácil de adivinar. Elige otra.'

/** Si `contrasena` aparece en Have I Been Pwned; `false` también si el servicio falla. */
export async function contrasenaFiltrada(contrasena: string): Promise<boolean> {
  const sha1 = createHash('sha1').update(contrasena).digest('hex').toUpperCase()
  const prefijo = sha1.slice(0, 5)
  const sufijo = sha1.slice(5)

  try {
    const respuesta = await fetch(`${URL_RANGO}${prefijo}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'Rotamos' },
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      cache: 'no-store',
    })
    if (!respuesta.ok) return false
    // Una línea «SUFIJO:VECES» por hash del rango; las de relleno llevan 0.
    for (const linea of (await respuesta.text()).split('\n')) {
      const [sufijoLinea, veces] = linea.trim().split(':')
      if (sufijoLinea === sufijo) return Number(veces) > 0
    }
    return false
  } catch {
    console.warn('contrasenaFiltrada: Have I Been Pwned no ha respondido; se acepta la contraseña.')
    return false
  }
}

/**
 * La política completa de una contraseña elegida por la persona, en el
 * servidor: la de `validarContrasenaNueva` (la que también comprueba el
 * formulario) y, si la cumple, que no esté filtrada. Mensaje de error o null.
 */
export async function comprobarContrasenaElegida(contrasena: unknown): Promise<string | null> {
  const error = validarContrasenaNueva(contrasena)
  if (error) return error
  return (await contrasenaFiltrada(contrasena as string)) ? ERROR_CONTRASENA_FILTRADA : null
}
