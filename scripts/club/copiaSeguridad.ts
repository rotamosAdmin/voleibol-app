/**
 * Copia de seguridad de cada club (techdebt #903): qué clubes de
 * `.env.local.<club>` entran en la copia diaria y el valor del secreto
 * `COPIAS_CLUBES` que lee el workflow «Copia de seguridad»
 * (docs/CI.md §"Copias de seguridad"). Lo usa `npm run copias:clubes`
 * (`copiasClubes.ts`).
 *
 * Cada club declara su copia con tres variables, las tres o ninguna:
 * `COPIA_DATABASE_URL` (pooler con el rol de solo lectura
 * `copia_seguridad.<ref>`) y la clave S3 de su Storage
 * (`COPIA_S3_ACCESS_KEY_ID`, `COPIA_S3_SECRET_ACCESS_KEY`). Como con la web
 * pública, el secreto se reescribe siempre entero: un club que faltara se
 * quedaría sin copia.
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

export const ROL_COPIA_SEGURIDAD = 'copia_seguridad'

const VARIABLES = ['COPIA_DATABASE_URL', 'COPIA_S3_ACCESS_KEY_ID', 'COPIA_S3_SECRET_ACCESS_KEY'] as const

export type ClubCopia = {
  club: string
  ref: string
  databaseUrl: string
  s3AccessKeyId: string
  s3SecretAccessKey: string
}

export type ClubesCopia = {
  conCopia: ClubCopia[]
  /** Clubes sin ninguna de las tres variables: no tienen copia. */
  sinCopia: string[]
  errores: { club: string; mensaje: string }[]
}

/** La copia de un club según su `.env.local.<club>`; `null` si no tiene. */
export function copiaDeClub(club: string, variables: Record<string, string | undefined>): ClubCopia | null {
  const valores = Object.fromEntries(VARIABLES.map((v) => [v, variables[v]?.trim() ?? ''])) as Record<
    (typeof VARIABLES)[number],
    string
  >
  const faltan = VARIABLES.filter((v) => !valores[v])
  if (faltan.length === VARIABLES.length) return null
  if (faltan.length > 0) throw new ErrorEntornoClub(`Faltan ${faltan.join(', ')} (van las tres o ninguna).`)

  const ref = comprobarCoherencia(variables, { requerirApp: false })
  const databaseUrl = valores.COPIA_DATABASE_URL
  const refCopia = refDeUrl(databaseUrl)
  if (refCopia === null) throw new ErrorEntornoClub('COPIA_DATABASE_URL no es una URL de Supabase reconocible.')
  if (refCopia === REF_LOCAL) {
    throw new ErrorEntornoClub('COPIA_DATABASE_URL apunta a la base local: GitHub Actions no puede conectar con ella.')
  }
  if (refCopia !== ref) {
    throw new ErrorEntornoClub(`COPIA_DATABASE_URL es de otro proyecto Supabase (${refCopia}, el club es ${ref}).`)
  }
  const rol = rolDeUrl(databaseUrl)
  if (rol !== ROL_COPIA_SEGURIDAD) {
    throw new ErrorEntornoClub(
      `COPIA_DATABASE_URL conecta como ${rol}: debe ser el rol de solo lectura ${ROL_COPIA_SEGURIDAD}.<ref>.`,
    )
  }
  return {
    club,
    ref,
    databaseUrl: codificarCredenciales(databaseUrl),
    s3AccessKeyId: valores.COPIA_S3_ACCESS_KEY_ID,
    s3SecretAccessKey: valores.COPIA_S3_SECRET_ACCESS_KEY,
  }
}

/** Todos los clubes de `dir`; los errores se acumulan por club, no paran la lectura. */
export function leerClubesCopia(dir = process.cwd()): ClubesCopia {
  const resultado: ClubesCopia = { conCopia: [], sinCopia: [], errores: [] }
  for (const club of listarClubes(dir)) {
    try {
      const copia = copiaDeClub(club, parse(readFileSync(rutaEnvClub(club, dir))))
      if (!copia) {
        resultado.sinCopia.push(club)
        continue
      }
      const repetido = resultado.conCopia.find((c) => c.ref === copia.ref)
      if (repetido) throw new ErrorEntornoClub(`Es el mismo proyecto Supabase (${copia.ref}) que el club ${repetido.club}.`)
      resultado.conCopia.push(copia)
    } catch (error) {
      if (!(error instanceof ErrorEntornoClub)) throw error
      resultado.errores.push({ club, mensaje: `${path.basename(rutaEnvClub(club, dir))}: ${error.message}` })
    }
  }
  return resultado
}

/** Valor de `COPIAS_CLUBES` (`[{"club", "ref", "databaseUrl", "s3AccessKeyId", "s3SecretAccessKey"}]`), por club. */
export function secretoCopias(conCopia: ClubCopia[]): string {
  return JSON.stringify(
    [...conCopia]
      .sort((a, b) => a.club.localeCompare(b.club))
      .map(({ club, ref, databaseUrl, s3AccessKeyId, s3SecretAccessKey }) => ({
        club,
        ref,
        databaseUrl,
        s3AccessKeyId,
        s3SecretAccessKey,
      })),
  )
}
