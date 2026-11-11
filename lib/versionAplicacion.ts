import { version as versionPaquete } from '../package.json'

/** Versión de la aplicación y, si se conoce, cuándo se compiló (ISO 8601). */
export type VersionAplicacion = {
  version: string
  /** `null` si la app no se ha compilado con next.config.ts (tests, scripts). */
  fechaCompilacion: string | null
}

/**
 * Número de versión de la aplicación: el de `package.json`, que
 * `next.config.ts` fija como `APP_VERSION` al compilar (también en el
 * navegador). Sin esa variable (tests, scripts) se lee de `package.json`.
 * Se muestra en el pie de las pantallas previas al login (solo el número).
 */
export const VERSION_APLICACION: string = process.env.APP_VERSION ?? versionPaquete

/**
 * Versión y fecha de compilación (= despliegue, en Vercel) de Ajustes ›
 * Identidad. La fecha la fija `next.config.ts` (`APP_FECHA_COMPILACION`) al
 * compilar; con `npm run dev` es la del arranque del servidor.
 */
export const INFORMACION_VERSION: VersionAplicacion = {
  version: VERSION_APLICACION,
  fechaCompilacion: process.env.APP_FECHA_COMPILACION ?? null,
}
