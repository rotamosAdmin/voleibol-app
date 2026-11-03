import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Comprueba la cabecera `Authorization: Bearer <CRON_SECRET>` de las rutas
 * de mantenimiento `/api/*` que lanzan los crons. Sin `CRON_SECRET` en el
 * servidor no autoriza nunca. Comparación en tiempo constante: se comparan
 * los sha256 (misma longitud siempre) para no delatar ni el contenido ni la
 * longitud del secreto.
 */
export function autorizadoComoCron(peticion: Request): boolean {
  const secreto = process.env.CRON_SECRET
  if (!secreto) return false

  const cabecera = peticion.headers.get('authorization') ?? ''
  const esperado = createHash('sha256').update(`Bearer ${secreto}`).digest()
  const recibido = createHash('sha256').update(cabecera).digest()
  return timingSafeEqual(esperado, recibido)
}
