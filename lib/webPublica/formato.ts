import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { PaletaClub } from '@/lib/paletaClub'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import type { PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

/**
 * Versión del formato de `datos.json` de la web pública (feature #728).
 * Súbela en cualquier cambio incompatible: estructura (páginas) y datos se
 * publican por separado, y una página que encuentra otra versión muestra
 * "Datos en actualización" en vez de fallar hasta la siguiente
 * regeneración.
 */
export const VERSION_FORMATO_WEB_PUBLICA = 1

/** Fichero de datos de cada club, junto a sus páginas (`/<slug>/datos.json`). */
export const FICHERO_DATOS_WEB_PUBLICA = 'datos.json'

/**
 * Origen de la web pública: el único desde el que la app acepta el aviso de
 * visita (`/api/visitas-web-publica`, feature #774).
 */
export const ORIGEN_WEB_PUBLICA = 'https://rotamos.github.io'

/** Escudo del club en su carpeta de la web pública (PNG, lo convierte el script de datos). */
export const FICHERO_ESCUDO_CLUB_WEB_PUBLICA = 'escudo-club.png'

/**
 * Favicon (32 px) e icono de Apple (180 px) del club, junto al escudo
 * (feature #810): los genera el script de datos con `iconoClub`, como
 * `/api/club/icono` en la app, y los enlaza `app/[club]/layout.publica.tsx`.
 * Sin escudo no existen y el navegador muestra su icono genérico.
 */
export const FICHERO_FAVICON_WEB_PUBLICA = 'favicon.png'
export const FICHERO_ICONO_APPLE_WEB_PUBLICA = 'apple-touch-icon.png'

/**
 * Carpeta de los logotipos de los patrocinadores en la carpeta del club
 * (bugfix #823): `patrocinadores/<id>.png`, copiados del bucket `club` por el
 * script de datos, como el escudo.
 */
export const CARPETA_PATROCINADORES_WEB_PUBLICA = 'patrocinadores'

export type DatosWebPublica = {
  version: typeof VERSION_FORMATO_WEB_PUBLICA
  /** Momento de la generación (ISO, UTC): "Actualizado el …". */
  generadoEn: string
  club: {
    nombre: string
    nombreCorto: string
    /** `FICHERO_ESCUDO_CLUB_WEB_PUBLICA` si se pudo descargar; `null`, `Shield` (como `EscudoClub`). */
    escudoUrl: string | null
    /** `clubes.paleta` ya completada (`paletaDesdeBD`, Ajustes › Apariencia); `null` si el club no la personalizó: mandan los colores de `@theme`. */
    paleta: PaletaClub | null
    /**
     * «Orden aleatorio» de Ajustes › Patrocinadores (#819): la página baraja
     * `patrocinadores` en cada carga. Opcional, como `patrocinadores`.
     */
    patrocinadoresOrdenAleatorio?: boolean
    /**
     * Zona horaria del club (Ajustes › General): la de todas las fechas y
     * horas de la página. Opcional: un `datos.json` de antes no la trae y se
     * usa `ZONA_HORARIA_POR_DEFECTO`, sin subir la versión.
     */
    zonaHoraria?: string
  }
  temporadaNombre: string | null
  /** Equipos de la temporada activa, por nombre. */
  equipos: { id: string; nombre: string }[]
  /** Partidos de la temporada activa, sin datos de personas (`entrenadorId`/`entrenadorNombre` siempre `null`). */
  partidos: PartidoAdmin[]
  clasificaciones: ClasificacionDeEquipo[]
  /**
   * Todos los partidos de las competiciones de la temporada activa (feature
   * #868): resultados del resto de la jornada y historial del rival. Opcional:
   * un `datos.json` de antes no lo trae y los bloques no se muestran, sin subir
   * la versión.
   */
  partidosCompeticion?: PartidoCompeticion[]
  /**
   * Patrocinadores activos en su orden, para la franja del pie (bugfix #823;
   * solo la franja, sin contacto). `logoUrl`, relativo a la carpeta del club
   * (`CARPETA_PATROCINADORES_WEB_PUBLICA`). Opcional: un `datos.json` de antes
   * no lo trae y la página no pinta la franja, sin subir la versión.
   */
  patrocinadores?: PatrocinadorVisible[]
  /**
   * URL de la app del club (`APP_URL`, sin barra final), a la que la página
   * avisa de cada visita para el contador de Ajustes › KPI (feature #774).
   * Opcional: un `datos.json` de antes no la trae y no se cuenta nada, sin
   * subir la versión.
   */
  appUrl?: string
}

/** `datos` es un `DatosWebPublica` de esta versión (lo justo para no romper la página con un fichero de otra versión o a medias). */
export function esDatosWebPublicaValidos(datos: unknown): datos is DatosWebPublica {
  if (!datos || typeof datos !== 'object') return false
  const d = datos as Record<string, unknown>
  return (
    d.version === VERSION_FORMATO_WEB_PUBLICA &&
    typeof d.generadoEn === 'string' &&
    !!d.club &&
    typeof d.club === 'object' &&
    Array.isArray(d.equipos) &&
    Array.isArray(d.partidos) &&
    Array.isArray(d.clasificaciones)
  )
}
