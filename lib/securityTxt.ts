/**
 * `/.well-known/security.txt` (RFC 9116, techdebt #1043): a quién avisar de
 * una vulnerabilidad. Lo sirve la app (`app/.well-known/security.txt/route.ts`)
 * y lo escribe en la raíz de la web pública `scripts/web-publica/generarDatos.ts`
 * en cada regeneración diaria, así `Expires` nunca se queda atrás.
 */

/** Contacto de seguridad: el mismo buzón del equipo de Rotamos para los dos sitios. */
export const CONTACTO_SEGURIDAD = 'mailto:equipo@rotamos.es'

/** El RFC pide una caducidad de menos de un año; se renueva sola en cada petición o regeneración. */
const DIAS_VIGENCIA = 180

export const RUTA_SECURITY_TXT = '.well-known/security.txt'

export function contenidoSecurityTxt(ahora: Date = new Date()): string {
  const expira = new Date(ahora.getTime() + DIAS_VIGENCIA * 24 * 60 * 60 * 1000)
  return [
    `Contact: ${CONTACTO_SEGURIDAD}`,
    `Expires: ${expira.toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    'Preferred-Languages: es, en',
    '',
  ].join('\n')
}
