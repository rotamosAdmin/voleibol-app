import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import { quitarAcentos } from './fontventaApoyo'
import { almacenClupikEnStorage, type AlmacenPaginasClupik, type FicheroAlmacen } from './almacenClupik'
import {
  esPaginaDeRetoClupik,
  identificarPaginaClupik,
  leerCalendarioClupik,
  leerClasificacionClupik,
  type FilaClasificacionClupik,
  type PaginaGrupoClupik,
  type PartidoClupik,
} from './paginasClupik'

// Cliente de las páginas de Clupik (clupik.pro, sobre Leverade), donde
// publican sus competiciones organizadores como ADS Sierra. Clupik pone un
// reto anti-bots a toda visita nueva que no sea un navegador, así que la app
// no le pide nada (análisis #564, feature #1063): el admin guarda desde su
// navegador el calendario y la clasificación de cada grupo y los sube a
// Storage (almacenClupik.ts), y este cliente los lee de ahí con los lectores
// de paginasClupik.ts. El adaptador (ClupikAdapter.ts) lo usa por
// composición, igual que FMVB/RFEVB usan `ClienteFontventa`.
//
// Carpetas: `<temporada>/<categoría>[/<fase>[/<grupo>]]/`. Una carpeta con
// páginas es una competición de la app y su `external_id` es su ruta sin la
// temporada: `<categoría>/<fase>/<grupo>` si hay fases y grupos,
// `<categoría>/<fase>` si la fase no tiene grupos y `<categoría>` si la
// categoría es una sola competición (monofase y monogrupo, p. ej. una liga a
// ida y vuelta). Una carpeta tiene páginas o subcarpetas, no las dos cosas;
// la temporada (`temporada_externa`) es el nombre de la temporada de la app
// en minúsculas y con guiones. Los nombres de las páginas no importan: cada
// una dice qué es por su dirección, y si hay más de una de un tipo vale la
// última subida.

/** Un nombre de carpeta: minúsculas, números, guiones y guiones bajos («1fase», «grupooro»). */
export const RE_CARPETA_CLUPIK = /^[a-z0-9][a-z0-9_-]{0,59}$/
const RE_EXTERNAL_ID = /^[a-z0-9][a-z0-9_-]{0,59}(\/[a-z0-9][a-z0-9_-]{0,59}){0,2}$/

/** Carpeta de una temporada de la app: «Temporada 2026/27» → «temporada-2026-27». */
export function carpetaDeTemporada(nombre: string): string {
  const carpeta = quitarAcentos(nombre)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  if (!carpeta) throw new ErrorDeNegocio(`La temporada «${nombre}» no tiene un nombre válido para su carpeta de Clupik.`)
  return carpeta
}

function comprobarCarpeta(nombre: string, donde: string): string {
  if (!RE_CARPETA_CLUPIK.test(nombre)) {
    throw new ErrorDeNegocio(
      `La carpeta «${donde}/${nombre}» de Clupik no tiene un nombre válido: usa solo minúsculas, números y guiones, sin espacios ni acentos (p. ej. «1fase», «grupooro»).`
    )
  }
  return nombre
}

/** Carpeta de una competición en el bucket, a partir de su `external_id` (`<temporada>/<categoría>[/<fase>[/<grupo>]]`). */
export function carpetaDeGrupo(temporadaExterna: string, externalId: string): string {
  if (!RE_CARPETA_CLUPIK.test(temporadaExterna) || !RE_EXTERNAL_ID.test(externalId)) {
    throw new ErrorDeNegocio(`La competición de Clupik («${externalId}») no tiene la forma <categoría>[/<fase>[/<grupo>]]: vuelve a enlazarla.`)
  }
  return `${temporadaExterna}/${externalId}`
}

/** Una competición guardada: su fase y su grupo, `null` si la categoría (o la fase) no los tiene. */
export type CompeticionGuardadaClupik = { fase: string | null; grupo: string | null }
export type PaginasGrupoClupik = { partidos: PartidoClupik[]; clasificacion: FilaClasificacionClupik[] }

/** Una página de un grupo ya identificada, con su fichero (en Storage o, al subirla, en el disco). */
export type PaginaLeida = PaginaGrupoClupik & { fichero: FicheroAlmacen; html: string }

/** La subida más reciente (las fechas ISO se ordenan como texto). */
function ultima(paginas: PaginaLeida[]): PaginaLeida | undefined {
  return [...paginas].sort((a, b) => (b.fichero.actualizadoEn ?? '').localeCompare(a.fichero.actualizadoEn ?? ''))[0]
}

/** Qué página es un HTML guardado de la carpeta de un grupo; si no es de un grupo, por qué. */
export function identificarFichero(carpeta: string, fichero: FicheroAlmacen, html: string): PaginaLeida {
  const pagina = identificarPaginaClupik(html)
  if (pagina) return { ...pagina, fichero, html }
  if (esPaginaDeRetoClupik(html)) {
    throw new ErrorDeNegocio(`«${fichero.nombre}» (carpeta «${carpeta}») es la pantalla «Comprobando tu navegador» de Clupik: vuelve a guardar la página cuando cargue.`)
  }
  throw new ErrorDeNegocio(`«${fichero.nombre}» (carpeta «${carpeta}») no es un calendario ni una clasificación de Clupik.`)
}

/**
 * Las dos páginas de un grupo que valen (la última de cada tipo), comprobadas:
 * están las dos, el calendario es el de todas las jornadas y son del mismo
 * grupo. La usan la sincronización y el script de subida (`npm run
 * clupik:subir`), que así rechaza antes de subir lo que la app rechazaría.
 */
export function paginasValidasDeGrupo(carpeta: string, paginas: PaginaLeida[]): { calendario: PaginaLeida; clasificacion: PaginaLeida } {
  const calendario = ultima(paginas.filter((p) => p.tipo === 'calendario'))
  const clasificacion = ultima(paginas.filter((p) => p.tipo === 'clasificacion'))
  if (!calendario) throw new ErrorDeNegocio(`Falta la página de Calendario en la carpeta «${carpeta}» de Clupik.`)
  if (!clasificacion) throw new ErrorDeNegocio(`Falta la página de Clasificación en la carpeta «${carpeta}» de Clupik.`)
  if (!calendario.todasLasJornadas) {
    throw new ErrorDeNegocio(
      `El calendario de la carpeta «${carpeta}» no es el de todas las jornadas: guárdalo con todas las jornadas a la vista (su dirección termina en /all).`
    )
  }
  const mismoGrupo = calendario.torneo === clasificacion.torneo && (clasificacion.grupo === null || clasificacion.grupo === calendario.grupo)
  if (!mismoGrupo) throw new ErrorDeNegocio(`El calendario y la clasificación de la carpeta «${carpeta}» no son del mismo grupo de Clupik.`)
  return { calendario, clasificacion }
}

/** Partidos y clasificación de las dos páginas válidas de un grupo. */
export function leerPaginasDeGrupo(carpeta: string, paginas: PaginaLeida[]): PaginasGrupoClupik {
  const { calendario, clasificacion } = paginasValidasDeGrupo(carpeta, paginas)
  return { partidos: leerCalendarioClupik(calendario.html), clasificacion: leerClasificacionClupik(clasificacion.html) }
}

export class ClienteClupik {
  // getFixtures/getResults/getStandings/getCompetitionMatches se llaman a la
  // vez (CompetitionService) y todas necesitan las dos páginas: se guarda la
  // promesa para que cada grupo se lea una sola vez.
  private readonly grupos = new Map<string, Promise<PaginasGrupoClupik>>()

  constructor(private readonly almacen: AlmacenPaginasClupik = almacenClupikEnStorage()) {}

  /** Crea las carpetas de las categorías que todavía no existen en la temporada. */
  async asegurarCarpetas(temporada: string, categorias: readonly string[]): Promise<void> {
    const existentes = new Set(await this.almacen.carpetas(temporada))
    for (const categoria of categorias) {
      if (!existentes.has(categoria)) await this.almacen.crearCarpeta(`${temporada}/${categoria}`)
    }
  }

  /**
   * Las competiciones que el admin ha creado dentro de una categoría: sus
   * carpetas de grupo (`<fase>/<grupo>`, aunque aún estén vacías), las de fase
   * con páginas (`<fase>`, sin grupos) y la propia categoría si tiene páginas.
   */
  async competicionesDeCategoria(temporada: string, categoria: string): Promise<CompeticionGuardadaClupik[]> {
    const visitar = async (ruta: string, partes: string[]): Promise<CompeticionGuardadaClupik[]> => {
      if (partes.length === 2) return [{ fase: partes[0], grupo: partes[1] }]
      const [hijas, ficheros] = await Promise.all([this.almacen.carpetas(ruta), this.almacen.ficherosHtml(ruta)])
      const propia: CompeticionGuardadaClupik[] = ficheros.length > 0 ? [{ fase: partes[0] ?? null, grupo: null }] : []
      const siguientes = await Promise.all(hijas.map((hija) => visitar(`${ruta}/${comprobarCarpeta(hija, ruta)}`, [...partes, hija])))
      return [...propia, ...siguientes.flat()]
    }
    return visitar(`${temporada}/${categoria}`, [])
  }

  paginasDeGrupo(carpeta: string): Promise<PaginasGrupoClupik> {
    let promesa = this.grupos.get(carpeta)
    if (!promesa) {
      promesa = this.leerGrupo(carpeta)
      this.grupos.set(carpeta, promesa)
    }
    return promesa
  }

  /** La clasificación sola (para elegir el equipo al enlazar), sin exigir todavía el calendario. */
  async clasificacionDeGrupo(carpeta: string): Promise<FilaClasificacionClupik[]> {
    const clasificacion = ultima((await this.leerPaginas(carpeta)).filter((p) => p.tipo === 'clasificacion'))
    if (!clasificacion) throw new ErrorDeNegocio(`Falta la página de Clasificación en la carpeta «${carpeta}» de Clupik.`)
    return leerClasificacionClupik(clasificacion.html)
  }

  private async leerPaginas(carpeta: string): Promise<PaginaLeida[]> {
    const ficheros = await this.almacen.ficherosHtml(carpeta)
    return Promise.all(ficheros.map(async (fichero) => identificarFichero(carpeta, fichero, await this.almacen.leer(`${carpeta}/${fichero.nombre}`))))
  }

  private async leerGrupo(carpeta: string): Promise<PaginasGrupoClupik> {
    return leerPaginasDeGrupo(carpeta, await this.leerPaginas(carpeta))
  }
}
