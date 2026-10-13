import { NOMBRE_PRODUCTO } from '@/lib/producto'
import type { ColoresEmail } from './coloresEmail'

/**
 * Línea final "Enviado con Rotamos" de todo email saliente (feature #733),
 * en texto plano y en HTML, discreta (`textoSecundario`): el remitente y el
 * contenido son del club; esto solo dice con qué aplicación se envía. Cada
 * envío la añade al final de su `text` y de su `html`.
 */
export function pieEmail(colores: ColoresEmail): { text: string; html: string } {
  return {
    text: `\n\n--\nEnviado con ${NOMBRE_PRODUCTO}`,
    html: `
      <p style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin:24px 0 0; padding-top:12px; border-top:1px solid ${colores.borde}; font-size:12px; color:${colores.textoSecundario};">Enviado con ${NOMBRE_PRODUCTO}</p>
    `,
  }
}
