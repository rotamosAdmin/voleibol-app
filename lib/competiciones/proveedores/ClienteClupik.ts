import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import {
  esPaginaDeRetoClupik,
  leerCalendarioClupik,
  leerClasificacionClupik,
  type FilaClasificacionClupik,
  type PartidoClupik,
} from './paginasClupik'

// Cliente de la web pública de Clupik (clupik.pro, sobre Leverade), donde
// publican sus competiciones organizadores como ADS Sierra. No hay API
// gratuita: se leen las páginas de calendario y clasificación de cada grupo
// (paginasClupik.ts). El adaptador (ClupikAdapter.ts) lo usa por composición,
// igual que FMVB/RFEVB usan `ClienteFontventa`, y no hace `fetch` propio.
//
// Clupik tiene un reto anti-bots (HTTP 429 «Comprobando tu navegador») que
// salta con unas pocas peticiones y dura horas: no se intenta resolver ni se
// reintenta (docs/DECISIONES.md §«Organizadores de competición»). Cada página
// se pide una sola vez por sincronización, y un bloqueo es un error de
// sincronización más.

const ORIGEN = 'https://clupik.pro'
const CDN_ESCUDOS = 'https://cdn.leverade.com/thumbnails/'
const TIEMPO_LIMITE_MS = 20_000
/**
 * Miniaturas que se piden al CDN, de mayor a menor: solo sirve las ya
 * generadas (un tamaño que no existe responde 403 `AccessDenied`). La de
 * 30x30 es la que enlazan las páginas de Clupik, así que siempre está.
 */
const TAMANOS_MINIATURA = ['90x90', '30x30'] as const
const CLAVE_ESCUDO_VALIDA = /^[A-Za-z0-9]{1,40}$/
const RE_REFERENCIA = /^(\d{1,20})-(\d{1,20})$/

export const ERROR_CLUPIK_SIN_RESPUESTA = 'Clupik no ha respondido; se reintentará en la próxima sincronización.'

/** Un grupo de Clupik: `competiciones.external_id` es `<torneo>-<grupo>`, porque sus páginas piden los dos. */
export type GrupoClupik = { torneo: string; grupo: string }

export function grupoClupikDe(externalId: string): GrupoClupik {
  const m = RE_REFERENCIA.exec(externalId)
  if (!m) throw new ErrorDeNegocio(`El id de la competición en Clupik («${externalId}») no tiene la forma <torneo>-<grupo>.`)
  return { torneo: m[1], grupo: m[2] }
}

async function pedirPagina(ruta: string): Promise<string> {
  let respuesta: Response
  try {
    respuesta = await fetch(`${ORIGEN}${ruta}`, {
      headers: { Accept: 'text/html', 'Accept-Language': 'es-ES,es;q=0.9' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    })
  } catch {
    throw new ErrorDeNegocio(ERROR_CLUPIK_SIN_RESPUESTA)
  }
  if (!respuesta.ok) throw new ErrorDeNegocio(ERROR_CLUPIK_SIN_RESPUESTA)
  const html = await respuesta.text()
  if (esPaginaDeRetoClupik(html)) throw new ErrorDeNegocio(ERROR_CLUPIK_SIN_RESPUESTA)
  return html
}

export class ClienteClupik {
  // getFixtures/getResults/getStandings/getCompetitionMatches se llaman a la
  // vez (CompetitionService) y todas necesitan las dos páginas: se guarda la
  // promesa para que cada página se pida una sola vez.
  private readonly paginas = new Map<string, Promise<string>>()

  private pagina(ruta: string): Promise<string> {
    let promesa = this.paginas.get(ruta)
    if (!promesa) {
      promesa = pedirPagina(ruta)
      this.paginas.set(ruta, promesa)
    }
    return promesa
  }

  async calendario({ torneo, grupo }: GrupoClupik): Promise<PartidoClupik[]> {
    return leerCalendarioClupik(await this.pagina(`/es/tournament/${torneo}/calendar/${grupo}/all`))
  }

  async clasificacion({ torneo, grupo }: GrupoClupik): Promise<FilaClasificacionClupik[]> {
    return leerClasificacionClupik(await this.pagina(`/es/tournament/${torneo}/ranking/${grupo}`))
  }
}

/**
 * Escudo de un club por la clave de su imagen en el CDN de Leverade (la que
 * comparten todos los equipos del club): lo guarda `escudosGuardados.ts` como
 * los de las federaciones. La clave se valida antes de pedir nada.
 */
export async function obtenerEscudoClupik(clave: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  if (!CLAVE_ESCUDO_VALIDA.test(clave)) return null
  for (const tamano of TAMANOS_MINIATURA) {
    const respuesta = await fetch(`${CDN_ESCUDOS}${clave}.${tamano}.jpg`, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    })
    if (respuesta.ok) {
      return { cuerpo: await respuesta.arrayBuffer(), contentType: respuesta.headers.get('content-type') ?? 'image/jpeg' }
    }
  }
  return null
}
