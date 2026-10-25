import { version as versionPaquete } from '../package.json'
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
 * Versión y fecha de compilación vienen de next.config.ts (`env`); sin ellas
 * (tests, scripts) la versión es la de `package.json`. El entorno sale de
 * `VERCEL_ENV`; sin él, la app corre en el equipo de quien la desarrolla,
 * "Local".
 */
export async function obtenerVersionAplicacion(): Promise<VersionAplicacion> {
  const baseDatos = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ nombre: string | null }>('select ultima_migracion_aplicada() as nombre')
    return rows[0]?.nombre ?? null
  }).catch(() => null)

  const vercel = process.env.VERCEL_ENV
  return {
    version: process.env.APP_VERSION ?? versionPaquete,
    fechaCompilacion: process.env.APP_FECHA_COMPILACION ?? null,
    entorno: vercel ? (ENTORNOS_VERCEL[vercel] ?? vercel) : 'Local',
    baseDatos: baseDatos ? baseDatos.replace(/^\d+_/, '') : null,
  }
}
