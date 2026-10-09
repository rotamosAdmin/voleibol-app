import { conTransaccionSistema } from './db/conTransaccion'

export type VersionAplicacion = {
  version: string
  /** ISO 8601; `null` si la app no se ha compilado con next.config.ts. */
  fechaCompilacion: string | null
  entorno: string
  /** Última migración aplicada (sin el prefijo numérico), o `null` sin fuente fiable. */
  baseDatos: string | null
}

const ENTORNOS_VERCEL: Record<string, string> = {
  production: 'Producción',
  preview: 'Preview',
  development: 'Desarrollo',
}

/**
 * Bloque "Versión de la aplicación" de Ajustes › Identidad (feature #672).
 * Versión y fecha de compilación vienen de next.config.ts (`env`). Hasta
 * desplegar en Vercel (issue #571) no hay `VERCEL_ENV`: la app corre en el
 * equipo de quien la desarrolla, "Local".
 */
export async function obtenerVersionAplicacion(): Promise<VersionAplicacion> {
  const baseDatos = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ nombre: string | null }>('select ultima_migracion_aplicada() as nombre')
    return rows[0]?.nombre ?? null
  }).catch(() => null)

  const vercel = process.env.VERCEL_ENV
  return {
    version: process.env.APP_VERSION ?? '1.0.0',
    fechaCompilacion: process.env.APP_FECHA_COMPILACION ?? null,
    entorno: vercel ? (ENTORNOS_VERCEL[vercel] ?? vercel) : 'Local',
    baseDatos: baseDatos ? baseDatos.replace(/^\d+_/, '') : null,
  }
}
