/**
 * Web pública de cada club (feature #793): qué clubes de `.env.local.<club>`
 * se publican en `https://rotamos.github.io/<slug>/` y el valor del secreto
 * `WEB_PUBLICA_CLUBES` que lee el workflow «Publicar web pública» (feature
 * #728, docs/CI.md §"Web pública de partidos"). Lo usa
 * `npm run web-publica:clubes` (`publicarWebPublica.ts`).
 *
 * Cada club declara su web con dos variables opcionales, las dos o ninguna:
 * `WEB_PUBLICA_SLUG` y `WEB_PUBLICA_DATABASE_URL` (pooler con el rol
 * `web_publica.<ref>`). El secreto se reescribe siempre entero con todos
 * los clubes que las tengan: GitHub no deja leerlo, y un club que faltara
 * dejaría de publicarse.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from 'dotenv'
import {
  codificarCredenciales,
  comprobarCoherencia,
  ErrorEntornoClub,
  listarClubes,
  refDeUrl,
  REF_LOCAL,
  rolDeUrl,
  rutaEnvClub,
} from './entornoClub'

export const ROL_WEB_PUBLICA = 'web_publica'

/** El mismo formato que acepta `scripts/web-publica/generarDatos.ts`. */
const SLUG = /^[a-z0-9-]+$/

export const urlWebPublica = (slug: string) => `https://rotamos.github.io/${slug}/`

export type ClubWebPublica = {
  club: string
  slug: string
  databaseUrl: string
  /** `APP_URL` del club, sin barra final: a ella avisa la web de cada visita (feature #774). Solo si es https. */
  appUrl?: string
}

export type ClubesWebPublica = {
  publicados: ClubWebPublica[]
  /** Clubes sin ninguna de las dos variables: no tienen web pública. */
  sinWeb: string[]
  errores: { club: string; mensaje: string }[]
}

/** La web de un club según su `.env.local.<club>`; `null` si no tiene. */
export function webPublicaDeClub(club: string, variables: Record<string, string | undefined>): ClubWebPublica | null {
  const slug = variables.WEB_PUBLICA_SLUG?.trim() ?? ''
  const databaseUrl = variables.WEB_PUBLICA_DATABASE_URL?.trim() ?? ''
  if (!slug && !databaseUrl) return null
  if (!slug) throw new ErrorEntornoClub('Falta WEB_PUBLICA_SLUG (tiene WEB_PUBLICA_DATABASE_URL).')
  if (!databaseUrl) throw new ErrorEntornoClub('Falta WEB_PUBLICA_DATABASE_URL (tiene WEB_PUBLICA_SLUG).')
  if (!SLUG.test(slug)) {
    throw new ErrorEntornoClub(`WEB_PUBLICA_SLUG no válido: "${slug}" (minúsculas, números y guiones).`)
  }

  const ref = comprobarCoherencia(variables, { requerirApp: false })
  const refWeb = refDeUrl(databaseUrl)
  if (refWeb === null) throw new ErrorEntornoClub('WEB_PUBLICA_DATABASE_URL no es una URL de Supabase reconocible.')
  if (refWeb === REF_LOCAL) {
    throw new ErrorEntornoClub('WEB_PUBLICA_DATABASE_URL apunta a la base local: GitHub Actions no puede conectar con ella.')
  }
  if (refWeb !== ref) {
    throw new ErrorEntornoClub(`WEB_PUBLICA_DATABASE_URL es de otro proyecto Supabase (${refWeb}, el club es ${ref}).`)
  }
  const rol = rolDeUrl(databaseUrl)
  if (rol !== ROL_WEB_PUBLICA) {
    throw new ErrorEntornoClub(
      `WEB_PUBLICA_DATABASE_URL conecta como ${rol}: debe ser el rol de solo lectura ${ROL_WEB_PUBLICA}.<ref>.`,
    )
  }
  const appUrl = variables.APP_URL?.trim().replace(/\/+$/, '')
  return {
    club,
    slug,
    databaseUrl: codificarCredenciales(databaseUrl),
    ...(appUrl?.startsWith('https://') ? { appUrl } : {}),
  }
}

/** Todos los clubes de `dir`; los errores se acumulan por club, no paran la lectura. */
export function leerClubesWebPublica(dir = process.cwd()): ClubesWebPublica {
  const resultado: ClubesWebPublica = { publicados: [], sinWeb: [], errores: [] }
  for (const club of listarClubes(dir)) {
    try {
      const web = webPublicaDeClub(club, parse(readFileSync(rutaEnvClub(club, dir))))
      if (!web) {
        resultado.sinWeb.push(club)
        continue
      }
      const repetido = resultado.publicados.find((p) => p.slug === web.slug)
      if (repetido) throw new ErrorEntornoClub(`WEB_PUBLICA_SLUG "${web.slug}" ya lo usa el club ${repetido.club}.`)
      resultado.publicados.push(web)
    } catch (error) {
      if (!(error instanceof ErrorEntornoClub)) throw error
      resultado.errores.push({ club, mensaje: `${path.basename(rutaEnvClub(club, dir))}: ${error.message}` })
    }
  }
  return resultado
}

/** Valor de `WEB_PUBLICA_CLUBES` (`[{"slug", "databaseUrl", "appUrl"?}]`), por slug. */
export function secretoWebPublica(publicados: ClubWebPublica[]): string {
  return JSON.stringify(
    [...publicados]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map(({ slug, databaseUrl, appUrl }) => ({ slug, databaseUrl, ...(appUrl ? { appUrl } : {}) })),
  )
}
