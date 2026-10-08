// Sin dependencias de Node: lo importa también page.tsx de Operaciones.

/**
 * Prefijo de la descripción de una solicitud de restablecimiento de
 * contraseña (feature #646): la crea el sistema cuando alguien pide
 * recuperar el acceso de una cuenta sin ningún email al que enviar el
 * enlace. Mismo patrón que `MARCADOR_ALERTA` (lib/auth/limiteIntentos.ts).
 */
export const MARCADOR_SOLICITUD_RESTABLECIMIENTO = 'Solicitud de restablecimiento de contraseña'

/**
 * Condición SQL sobre `operaciones` (alias `alias`) que identifica una
 * solicitud de restablecimiento: además del prefijo, `persona_id` y sin
 * `creador_id` — las solicitudes de entrenadores y tutores
 * (`crearSolicitud()`) llevan siempre creador y nunca persona, así que el
 * texto de una de ellas no puede hacerse pasar por esta.
 */
export function condicionSolicitudRestablecimiento(alias: string): string {
  return `(${alias}.tipo = 'solicitud' and ${alias}.creador_id is null and ${alias}.persona_id is not null
           and ${alias}.descripcion like '${MARCADOR_SOLICITUD_RESTABLECIMIENTO}%')`
}
