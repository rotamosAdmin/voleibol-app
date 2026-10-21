import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ErrorEntornoClub } from '@/scripts/club/entornoClub'
import { copiaDeClub, leerClubesCopia, secretoCopias } from '@/scripts/club/copiaSeguridad'

// Techdebt #903: la copia de seguridad de cada club se declara en su
// .env.local.<club> y el secreto COPIAS_CLUBES se genera con todos. Un club
// mal configurado no debe colarse en el secreto (la copia fallaría cada
// noche) ni copiarse con un rol que pueda escribir.

const REF = 'abcdefghijklmnopqrst'
const OTRO = 'zyxwvutsrqponmlkjihg'
const pooler = (usuario: string, ref: string, contrasena = 's3creta') =>
  `postgresql://${usuario}.${ref}:${contrasena}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`

const club = (ref = REF) => ({
  NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
  DATABASE_URL: pooler('postgres', ref),
})

const conCopia = (ref = REF, url = pooler('copia_seguridad', ref)) => ({
  ...club(ref),
  COPIA_DATABASE_URL: url,
  COPIA_S3_ACCESS_KEY_ID: 'clave',
  COPIA_S3_SECRET_ACCESS_KEY: 'secreto',
})

const mensaje = (fn: () => unknown) => {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorEntornoClub)
    return (error as Error).message
  }
  throw new Error('No ha lanzado')
}

describe('copiaDeClub', () => {
  it('sin ninguna de las tres variables, el club no tiene copia', () => {
    expect(copiaDeClub('dragons', club())).toBeNull()
  })

  it('devuelve el proyecto, la URL del rol copia_seguridad y la clave S3', () => {
    expect(copiaDeClub('dragons', conCopia())).toEqual({
      club: 'dragons',
      ref: REF,
      databaseUrl: pooler('copia_seguridad', REF),
      s3AccessKeyId: 'clave',
      s3SecretAccessKey: 'secreto',
    })
  })

  it('codifica la contraseña (pg_dump recibe la URL tal cual)', () => {
    const copia = copiaDeClub('d', conCopia(REF, pooler('copia_seguridad', REF, 'a#b/c')))
    expect(copia?.databaseUrl).toBe(pooler('copia_seguridad', REF, 'a%23b%2Fc'))
  })

  it('exige las tres variables', () => {
    const { COPIA_S3_SECRET_ACCESS_KEY: _, ...sinSecreto } = conCopia()
    expect(mensaje(() => copiaDeClub('d', sinSecreto))).toMatch('Faltan COPIA_S3_SECRET_ACCESS_KEY')
    expect(mensaje(() => copiaDeClub('d', { ...club(), COPIA_DATABASE_URL: pooler('copia_seguridad', REF) }))).toMatch(
      'Faltan COPIA_S3_ACCESS_KEY_ID, COPIA_S3_SECRET_ACCESS_KEY',
    )
  })

  it('rechaza la URL de otro proyecto Supabase', () => {
    expect(mensaje(() => copiaDeClub('d', conCopia(REF, pooler('copia_seguridad', OTRO))))).toMatch(
      'otro proyecto Supabase',
    )
  })

  it('rechaza la base local: GitHub Actions no llega', () => {
    const local = {
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      COPIA_DATABASE_URL: 'postgresql://copia_seguridad:x@127.0.0.1:54322/postgres',
      COPIA_S3_ACCESS_KEY_ID: 'clave',
      COPIA_S3_SECRET_ACCESS_KEY: 'secreto',
    }
    expect(mensaje(() => copiaDeClub('desa', local))).toMatch('base local')
  })

  it('rechaza cualquier usuario que no sea copia_seguridad (dueño, app o web pública)', () => {
    for (const usuario of ['postgres', 'app_voleibol', 'web_publica']) {
      expect(mensaje(() => copiaDeClub('d', conCopia(REF, pooler(usuario, REF))))).toMatch(`conecta como ${usuario}`)
    }
  })

  it('comprueba también la coherencia del resto del entorno del club', () => {
    const incoherente = { ...conCopia(), DATABASE_URL: pooler('postgres', OTRO) }
    expect(mensaje(() => copiaDeClub('d', incoherente))).toMatch('proyectos Supabase distintos')
  })
})

describe('leerClubesCopia', () => {
  let dir: string
  const escribir = (nombre: string, variables: Record<string, string>) =>
    writeFileSync(
      path.join(dir, `.env.local.${nombre}`),
      Object.entries(variables)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n'),
    )

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'copias-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('separa los clubes con copia, sin copia y con errores', () => {
    escribir('collado', conCopia(OTRO))
    escribir('dragons', conCopia())
    escribir('desa', club())
    escribir('roto', { ...club(), COPIA_S3_ACCESS_KEY_ID: 'clave' })

    const { conCopia: clubes, sinCopia, errores } = leerClubesCopia(dir)
    expect(clubes.map((c) => [c.club, c.ref])).toEqual([
      ['collado', OTRO],
      ['dragons', REF],
    ])
    expect(sinCopia).toEqual(['desa'])
    expect(errores).toEqual([{ club: 'roto', mensaje: expect.stringMatching(/^\.env\.local\.roto: Faltan/) }])
  })

  it('dos clubes del mismo proyecto Supabase son un error del segundo', () => {
    escribir('a', conCopia())
    escribir('b', conCopia())
    const { conCopia: clubes, errores } = leerClubesCopia(dir)
    expect(clubes.map((c) => c.club)).toEqual(['a'])
    expect(errores[0].mensaje).toMatch('que el club a')
  })
})

describe('secretoCopias', () => {
  it('genera el JSON que espera el workflow, ordenado por club', () => {
    const datos = (club: string, ref: string) => ({
      club,
      ref,
      databaseUrl: `postgresql://${club}`,
      s3AccessKeyId: `id-${club}`,
      s3SecretAccessKey: `secreto-${club}`,
    })
    expect(JSON.parse(secretoCopias([datos('dragons', REF), datos('collado', OTRO)]))).toEqual([
      datos('collado', OTRO),
      datos('dragons', REF),
    ])
  })
})
