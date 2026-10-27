// Configuración portable del club (feature #677, Ajustes › Identidad):
// formato del JSON de "Exportar configuración", para personalizar otra
// instalación independiente sin copiar datos operativos. La importación es
// la issue #725 (lib/importarConfiguracion.ts). Formato documentado en docs/ARCHITECTURE.md
// §"Exportación de configuración portable". Sin dependencias de servidor.

import type { DatosIdentidadClub } from './identidadClub'
import type { PaletaClub } from './paletaClub'

export const FORMATO_CONFIGURACION = 'voleibol-app/configuracion-club'

/**
 * Versión del esquema del fichero. Se sube cuando cambia algo que un
 * importador tenga que tratar distinto (un campo que se quita, se renombra o
 * cambia de tipo). Un campo nuevo y opcional no la sube: el importador
 * ignora lo que no conoce.
 */
export const VERSION_ESQUEMA_CONFIGURACION = 1

/**
 * Imagen del club en el fichero: `null` si el club no tiene; incrustada
 * (`data:` URI, ya recodificada por `sharp`) si se ha podido leer; si no,
 * el motivo, y la imagen se carga a mano en la otra instalación.
 */
export type ImagenConfiguracion =
  | { incluida: true; tipo: 'image/png' | 'image/jpeg'; datos: string }
  | { incluida: false; motivo: string }
  | null

export type ConfiguracionPortable = {
  formato: typeof FORMATO_CONFIGURACION
  versionEsquema: number
  /** ISO 8601. */
  exportadoEn: string
  versionAplicacion: string
  identidad: DatosIdentidadClub
  /** `paleta: null` = la paleta por defecto de la aplicación. */
  apariencia: { paleta: PaletaClub | null }
  /** `zonaHoraria`: IANA (feature #720); un fichero de antes no la trae. */
  general: { duracionEntrenamientoMinutos: number; zonaHoraria: string }
  imagenes: { escudo: ImagenConfiguracion; login: ImagenConfiguracion }
}

export type DatosConfiguracionGuardada = {
  identidad: DatosIdentidadClub
  paleta: PaletaClub | null
  duracionEntrenamientoMinutos: number
  zonaHoraria: string
}

/**
 * Monta el fichero con una lista cerrada de campos: copia uno a uno los de
 * la identidad en vez de esparcir el objeto, para que nada que se añada a
 * la consulta (un dato de otra pestaña, un secreto) acabe exportado sin
 * decidirlo aquí.
 */
export function construirConfiguracionPortable(
  datos: DatosConfiguracionGuardada,
  imagenes: ConfiguracionPortable['imagenes'],
  contexto: { exportadoEn: string; versionAplicacion: string }
): ConfiguracionPortable {
  const { identidad: i } = datos
  return {
    formato: FORMATO_CONFIGURACION,
    versionEsquema: VERSION_ESQUEMA_CONFIGURACION,
    exportadoEn: contexto.exportadoEn,
    versionAplicacion: contexto.versionAplicacion,
    identidad: {
      nombre: i.nombre,
      nombreCorto: i.nombreCorto,
      nombreApp: i.nombreApp,
      subtitulo: i.subtitulo,
      ciudad: i.ciudad,
      emailContacto: i.emailContacto,
      telefono: i.telefono,
      web: i.web,
      descripcion: i.descripcion,
      cif: i.cif,
      numeroRegistro: i.numeroRegistro,
      fechaConstitucion: i.fechaConstitucion,
      redInstagram: i.redInstagram,
      redX: i.redX,
      redFacebook: i.redFacebook,
      redYoutube: i.redYoutube,
    },
    apariencia: { paleta: datos.paleta },
    general: { duracionEntrenamientoMinutos: datos.duracionEntrenamientoMinutos, zonaHoraria: datos.zonaHoraria },
    imagenes,
  }
}

/** `configuracion-collado-villalba-2026-10-10.json`. */
export function nombreArchivoConfiguracion(nombreCorto: string, fechaISO: string): string {
  const base = nombreCorto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `configuracion-${base || 'club'}-${fechaISO}.json`
}
