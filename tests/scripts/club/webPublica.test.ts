import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ErrorEntornoClub } from '@/scripts/club/entornoClub'
import { leerClubesWebPublica, secretoWebPublica, webPublicaDeClub } from '@/scripts/club/webPublica'

// Feature #793: la web pública de cada club se declara en su
// .env.local.<club> y el secreto WEB_PUBLICA_CLUBES se genera con todos.
// Un club mal configurado no debe colarse en el secreto (el workflow
// fallaría en cada ejecución) ni dejar fuera a los demás en silencio.

const REF = 'abcdefghijklmnopqrst'
const OTRO = 'zyxwvutsrqponmlkjihg'
const pooler = (usuario: string, ref: string, contrasena = 's3creta') =>
  `postgresql://${usuario}.${ref}:${contrasena}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`

const club = (ref = REF) => ({
  NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
  DATABASE_URL: pooler('postgres', ref),
})

const conWeb = (slug: string, ref = REF, url = pooler('web_publica', ref)) => ({
  ...club(ref),
  WEB_PUBLICA_SLUG: slug,
  WEB_PUBLICA_DATABASE_URL: url,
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

describe('webPublicaDeClub', () => {
  it('sin ninguna de las dos variables, el club no tiene web', () => {
    expect(webPublicaDeClub('dragons', club())).toBeNull()
  })

  it('devuelve el slug y la URL del rol web_publica', () => {
    expect(webPublicaDeClub('dragons', conWeb('dragons-moralzarzal'))).toEqual({
      club: 'dragons',
      slug: 'dragons-moralzarzal',
      databaseUrl: pooler('web_publica', REF),
    })
  })

  it('codifica la contraseña (generarDatos la pasa tal cual a pg)', () => {
    const web = webPublicaDeClub('dragons', conWeb('dragons', REF, pooler('web_publica', REF, 'a#b/c')))
    expect(web?.databaseUrl).toBe(pooler('web_publica', REF, 'a%23b%2Fc'))
  })

  it('exige las dos variables', () => {
    expect(mensaje(() => webPublicaDeClub('d', { ...club(), WEB_PUBLICA_SLUG: 'd' }))).toMatch(
      'Falta WEB_PUBLICA_DATABASE_URL',
    )
    expect(
      mensaje(() => webPublicaDeClub('d', { ...club(), WEB_PUBLICA_DATABASE_URL: pooler('web_publica', REF) })),
    ).toMatch('Falta WEB_PUBLICA_SLUG')
  })

  it('rechaza un slug con mayúsculas, espacios u otros signos', () => {
    for (const slug of ['Dragons', 'dragons moralzarzal', 'dragons/x', 'dragóns']) {
      expect(mensaje(() => webPublicaDeClub('d', conWeb(slug)))).toMatch('WEB_PUBLICA_SLUG no válido')
    }
  })

  it('rechaza la URL de otro proyecto Supabase', () => {
    expect(mensaje(() => webPublicaDeClub('d', conWeb('d', REF, pooler('web_publica', OTRO))))).toMatch(
      'otro proyecto Supabase',
    )
  })

  it('rechaza la base local: GitHub Actions no llega', () => {
    const local = {
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      WEB_PUBLICA_SLUG: 'desa',
      WEB_PUBLICA_DATABASE_URL: 'postgresql://web_publica:web_publica@127.0.0.1:54322/postgres',
    }
    expect(mensaje(() => webPublicaDeClub('desa', local))).toMatch('base local')
  })

  it('rechaza cualquier usuario que no sea web_publica (dueño o app)', () => {
    for (const usuario of ['postgres', 'app_voleibol']) {
      expect(mensaje(() => webPublicaDeClub('d', conWeb('d', REF, pooler(usuario, REF))))).toMatch(
        `conecta como ${usuario}`,
      )
    }
  })

  it('comprueba también la coherencia del resto del entorno del club', () => {
    const incoherente = { ...conWeb('d'), DATABASE_URL: pooler('postgres', OTRO) }
    expect(mensaje(() => webPublicaDeClub('d', incoherente))).toMatch('proyectos Supabase distintos')
  })
})

describe('leerClubesWebPublica', () => {
  let dir: string
  const escribir = (nombre: string, variables: Record<string, string>) =>
    writeFileSync(
      path.join(dir, `.env.local.${nombre}`),
      Object.entries(variables)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n'),
    )

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'web-publica-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('separa los clubes con web, sin web y con errores', () => {
    escribir('collado', conWeb('cv-collado-villalba', OTRO))
    escribir('dragons', conWeb('dragons-moralzarzal'))
    escribir('desa', club())
    escribir('roto', { ...club(), WEB_PUBLICA_SLUG: 'roto' })

    const { publicados, sinWeb, errores } = leerClubesWebPublica(dir)
    expect(publicados.map((p) => [p.club, p.slug])).toEqual([
      ['collado', 'cv-collado-villalba'],
      ['dragons', 'dragons-moralzarzal'],
    ])
    expect(sinWeb).toEqual(['desa'])
    expect(errores).toEqual([{ club: 'roto', mensaje: expect.stringMatching(/^\.env\.local\.roto: Falta/) }])
  })

  it('un slug repetido es un error del segundo club', () => {
    escribir('a', conWeb('mismo'))
    escribir('b', conWeb('mismo', OTRO))
    const { publicados, errores } = leerClubesWebPublica(dir)
    expect(publicados.map((p) => p.club)).toEqual(['a'])
    expect(errores[0].mensaje).toMatch('ya lo usa el club a')
  })
})

describe('appUrl (feature #774)', () => {
  it('toma APP_URL del club, sin barra final, para que la web avise de cada visita', () => {
    const web = webPublicaDeClub('dragons', { ...conWeb('dragons'), APP_URL: 'https://dragons.rotamos.es/' })
    expect(web?.appUrl).toBe('https://dragons.rotamos.es')
  })

  it('sin APP_URL, o si no es https, no hay appUrl', () => {
    expect(webPublicaDeClub('dragons', conWeb('dragons'))).not.toHaveProperty('appUrl')
    expect(webPublicaDeClub('dragons', { ...conWeb('dragons'), APP_URL: 'http://localhost:3000' })).not.toHaveProperty('appUrl')
  })

  it('el secreto la lleva solo en los clubes que la tienen', () => {
    const secreto = secretoWebPublica([
      { club: 'dragons', slug: 'dragons', databaseUrl: 'postgresql://d', appUrl: 'https://dragons.rotamos.es' },
      { club: 'collado', slug: 'collado', databaseUrl: 'postgresql://c' },
    ])
    expect(JSON.parse(secreto)).toEqual([
      { slug: 'collado', databaseUrl: 'postgresql://c' },
      { slug: 'dragons', databaseUrl: 'postgresql://d', appUrl: 'https://dragons.rotamos.es' },
    ])
  })
})

describe('secretoWebPublica', () => {
  it('genera el JSON que espera el workflow, ordenado por slug y sin el nombre del fichero', () => {
    const secreto = secretoWebPublica([
      { club: 'dragons', slug: 'dragons-moralzarzal', databaseUrl: 'postgresql://d' },
      { club: 'collado', slug: 'cv-collado-villalba', databaseUrl: 'postgresql://c' },
    ])
    expect(JSON.parse(secreto)).toEqual([
      { slug: 'cv-collado-villalba', databaseUrl: 'postgresql://c' },
      { slug: 'dragons-moralzarzal', databaseUrl: 'postgresql://d' },
    ])
  })
})
