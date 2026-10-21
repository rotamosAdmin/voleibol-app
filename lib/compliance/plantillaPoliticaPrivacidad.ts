import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Plantilla de la política de privacidad (compliance/03) rellena con los
 * datos de un club — techdebt #784. Mismo resultado que el `INSERT` de la
 * migración que publica la versión vigente (`903-politica-privacidad-v4`):
 * texto desde "Información básica" hasta el final, marcadores entre
 * comillas invertidas sustituidos y, sin DPD, su línea quitada. La usa la
 * base de los tests (tests/setup/clubPiloto.ts) para publicar la política
 * del club de pruebas, que en una base nueva ya no siembran las migraciones.
 *
 * Fuera de la app a propósito: la página de privacidad lee `textos_legales`,
 * nunca este fichero.
 */

const RUTA_PLANTILLA = join(process.cwd(), 'compliance', '03-plantilla-politica-privacidad.md')
const INICIO_TEXTO_PUBLICADO = '## Información básica sobre protección de datos'
const LINEA_DPD = '- **Delegado de protección de datos:** `{{dpd_contacto}}`\n'

export type DatosPoliticaPrivacidad = {
  nombre: string
  razonSocial: string
  cif: string
  domicilio: string
  emailProteccionDatos: string
  dpdContacto: string | null
}

/** Texto publicable de la plantilla, con saltos LF (techdebt #664: la copia de trabajo puede tener CRLF). */
export function leerPlantillaPoliticaPrivacidad(): string {
  const fichero = readFileSync(RUTA_PLANTILLA, 'utf8').replace(/\r\n/g, '\n')
  const inicio = fichero.indexOf(INICIO_TEXTO_PUBLICADO)
  if (inicio === -1) throw new Error(`La plantilla no contiene «${INICIO_TEXTO_PUBLICADO}» (${RUTA_PLANTILLA}).`)
  return fichero.slice(inicio)
}

export function rellenarPlantillaPoliticaPrivacidad(plantilla: string, datos: DatosPoliticaPrivacidad): string {
  const base = datos.dpdContacto === null ? plantilla.replace(LINEA_DPD, '') : plantilla
  const marcadores: Record<string, string> = {
    nombre: datos.nombre,
    razon_social: datos.razonSocial,
    cif: datos.cif,
    domicilio: datos.domicilio,
    email_proteccion_datos: datos.emailProteccionDatos,
    dpd_contacto: datos.dpdContacto ?? '',
  }
  return base.replace(/`\{\{(\w+)\}\}`/g, (marcador, clave: string) => marcadores[clave] ?? marcador)
}
