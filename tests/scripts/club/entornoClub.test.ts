import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  cargarClub,
  codificarCredenciales,
  comprobarCoherencia,
  entornoProceso,
  errorDeConexion,
  ErrorEntornoClub,
  listarClubes,
  ocultarContrasena,
  refDeUrl,
  REF_LOCAL,
  rolDeUrl,
  variablesNeutralizadas,
} from '@/scripts/club/entornoClub'

// Feature #785: entorno por club (.env.local.<club>). La comprobación de
// coherencia evita el caso real del análisis #777 — DATABASE_URL de un
// proyecto y DATABASE_URL_APP de otro —, y la neutralización, que una
// variable que el club no define llegue de .env.local (de otro club).

const REF = 'abcdefghijklmnopqrst'
const OTRO = 'zyxwvutsrqponmlkjihg'
const pooler = (usuario: string, ref: string, contrasena = 's3creta') =>
  `postgresql://${usuario}.${ref}:${contrasena}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`

const clubCoherente = {
  NEXT_PUBLIC_SUPABASE_URL: `https://${REF}.supabase.co`,
  DATABASE_URL: pooler('postgres', REF),
  DATABASE_URL_APP: pooler('app_voleibol', REF),
}

describe('refDeUrl', () => {
  it('saca el <ref> de la URL de la API', () => {
    expect(refDeUrl(`https://${REF}.supabase.co`)).toBe(REF)
  })

  it('saca el <ref> del usuario del pooler', () => {
    expect(refDeUrl(pooler('app_voleibol', REF))).toBe(REF)
  })

  it('saca el <ref> de la conexión directa', () => {
    expect(refDeUrl(`postgresql://postgres:x@db.${REF}.supabase.co:5432/postgres`)).toBe(REF)
  })

  it('reconoce la base local (127.0.0.1 y localhost)', () => {
    expect(refDeUrl('http://127.0.0.1:54321')).toBe(REF_LOCAL)
    expect(refDeUrl('postgresql://postgres:postgres@localhost:54322/postgres')).toBe(REF_LOCAL)
  })

  it('tolera una contraseña sin codificar con @, # o /', () => {
    expect(refDeUrl(pooler('postgres', REF, 'a@b#c/d'))).toBe(REF)
  })

  it('devuelve null si no es de Supabase o al pooler le falta el <ref>', () => {
    expect(refDeUrl('postgresql://u:p@ejemplo.com:5432/db')).toBeNull()
    expect(refDeUrl('postgresql://postgres:p@aws-1-eu-west-1.pooler.supabase.com:5432/postgres')).toBeNull()
  })
})

describe('rolDeUrl', () => {
  it('quita el <ref> del usuario del pooler', () => {
    expect(rolDeUrl(pooler('app_voleibol', REF))).toBe('app_voleibol')
    expect(rolDeUrl(pooler('postgres', REF))).toBe('postgres')
  })

  it('deja el usuario tal cual en local', () => {
    expect(rolDeUrl('postgresql://app_voleibol:app_voleibol@127.0.0.1:54322/postgres')).toBe('app_voleibol')
  })
})

describe('comprobarCoherencia', () => {
  it('devuelve el <ref> si las tres URLs son del mismo proyecto', () => {
    expect(comprobarCoherencia(clubCoherente, { requerirApp: true })).toBe(REF)
  })

  it('acepta la base local', () => {
    const local = {
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      DATABASE_URL_APP: 'postgresql://app_voleibol:app_voleibol@127.0.0.1:54322/postgres',
    }
    expect(comprobarCoherencia(local, { requerirApp: true })).toBe(REF_LOCAL)
  })

  it('aborta si DATABASE_URL_APP es de otro proyecto (caso del análisis #777)', () => {
    const mezclado = { ...clubCoherente, DATABASE_URL_APP: pooler('app_voleibol', OTRO) }
    expect(() => comprobarCoherencia(mezclado, { requerirApp: true })).toThrow(/proyectos Supabase distintos/)
  })

  it('aborta si la URL de la API es de otro proyecto', () => {
    const mezclado = { ...clubCoherente, NEXT_PUBLIC_SUPABASE_URL: `https://${OTRO}.supabase.co` }
    expect(() => comprobarCoherencia(mezclado, { requerirApp: false })).toThrow(ErrorEntornoClub)
  })

  it('aborta si una es local y otra remota', () => {
    const mezclado = { ...clubCoherente, DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' }
    expect(() => comprobarCoherencia(mezclado, { requerirApp: true })).toThrow(/distintos/)
  })

  it('aborta si DATABASE_URL_APP conecta como dueño al arrancar la app, no al migrar', () => {
    const duenno = { ...clubCoherente, DATABASE_URL_APP: pooler('postgres', REF) }
    expect(() => comprobarCoherencia(duenno, { requerirApp: true })).toThrow(/dueño/)
    expect(comprobarCoherencia(duenno, { requerirApp: false })).toBe(REF)
  })

  it('exige DATABASE_URL_APP solo para arrancar la app', () => {
    const sinApp = { ...clubCoherente, DATABASE_URL_APP: '' }
    expect(() => comprobarCoherencia(sinApp, { requerirApp: true })).toThrow(/Faltan variables: DATABASE_URL_APP/)
    expect(comprobarCoherencia(sinApp, { requerirApp: false })).toBe(REF)
  })

  it('aborta si falta DATABASE_URL o la URL de la API', () => {
    expect(() => comprobarCoherencia({ DATABASE_URL: clubCoherente.DATABASE_URL }, { requerirApp: false })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    )
  })

  it('aborta si una URL no es reconocible', () => {
    const rara = { ...clubCoherente, DATABASE_URL: 'postgresql://u:p@ejemplo.com/db' }
    expect(() => comprobarCoherencia(rara, { requerirApp: false })).toThrow(/DATABASE_URL no es una URL/)
  })
})

describe('credenciales en las URLs', () => {
  it('codifica usuario y contraseña, y es idempotente', () => {
    const url = pooler('postgres', REF, 'a@b#c/d')
    const codificada = codificarCredenciales(url)
    expect(codificada).toBe(
      `postgresql://postgres.${REF}:a%40b%23c%2Fd@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`,
    )
    expect(codificarCredenciales(codificada)).toBe(codificada)
  })

  it('oculta la contraseña al mostrarla', () => {
    expect(ocultarContrasena(pooler('postgres', REF, 'a@b'))).toBe(
      `postgresql://postgres.${REF}:***@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`,
    )
  })
})

describe('ficheros del club', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'club-785-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  const escribir = (fichero: string, variables: Record<string, string>) =>
    writeFileSync(
      path.join(dir, fichero),
      Object.entries(variables)
        .map(([clave, valor]) => `${clave}=${valor}`)
        .join('\n'),
    )

  it('lista los clubes de .env.local.<club>, sin .env.local ni nombres no válidos', () => {
    escribir('.env.local', {})
    escribir('.env.local.dragons', {})
    escribir('.env.local.collado', {})
    escribir('.env.local-Viejo.prod', {})
    escribir('.env.club.example', {})
    expect(listarClubes(dir)).toEqual(['collado', 'dragons'])
  })

  it('carga un club coherente', () => {
    escribir('.env.local.dragons', clubCoherente)
    const club = cargarClub('dragons', { requerirApp: true, dir })
    expect(club.ref).toBe(REF)
    expect(club.variables.DATABASE_URL).toBe(clubCoherente.DATABASE_URL)
  })

  it('nombra el fichero cuando el club no es coherente', () => {
    escribir('.env.local.dragons', { ...clubCoherente, DATABASE_URL_APP: pooler('app_voleibol', OTRO) })
    expect(() => cargarClub('dragons', { requerirApp: true, dir })).toThrow(/^\.env\.local\.dragons: /)
  })

  it('lista los disponibles si falta el club o no existe', () => {
    escribir('.env.local.dragons', clubCoherente)
    expect(() => cargarClub(undefined, { requerirApp: true, dir })).toThrow(/Clubes disponibles: dragons/)
    expect(() => cargarClub('collado', { requerirApp: true, dir })).toThrow(/No existe \.env\.local\.collado/)
  })

  it('rechaza un nombre que saldría del directorio', () => {
    expect(() => cargarClub('../prod', { requerirApp: true, dir })).toThrow(/no válido/)
  })

  it('vacía las variables de los .env de Next que el club no define', () => {
    escribir('.env.local', { ...clubCoherente, SMTP_USER: 'collado', GOOGLE_CLIENT_ID: 'g' })
    escribir('.env', { OTRA: 'x' })
    const club = { DATABASE_URL: 'd', NEXT_PUBLIC_SUPABASE_URL: 'n', GOOGLE_CLIENT_ID: '' }
    expect(variablesNeutralizadas(club, dir)).toEqual({ DATABASE_URL_APP: '', SMTP_USER: '', OTRA: '' })
  })

  it('las variables del club pisan las de la shell', () => {
    escribir('.env.local.dragons', clubCoherente)
    const club = cargarClub('dragons', { requerirApp: true, dir })
    const anterior = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'postgresql://postgres:x@otra-base:5432/postgres'
    try {
      expect(entornoProceso(club).DATABASE_URL).toBe(clubCoherente.DATABASE_URL)
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = anterior
    }
  })
})

describe('errorDeConexion', () => {
  // Pendiente de la feature #786: sin esto, un ENOTFOUND puntual del pooler
  // salía como la traza completa de Node.
  it('resume el error de red sin la contraseña', () => {
    const fallo = Object.assign(new Error('getaddrinfo ENOTFOUND aws-1-eu-central-1.pooler.supabase.com'), {
      code: 'ENOTFOUND',
    })
    const error = errorDeConexion('dragons', 'DATABASE_URL', pooler('postgres', REF), fallo)
    expect(error).toBeInstanceOf(ErrorEntornoClub)
    expect(error.message).toMatch('No se puede conectar con la base de «dragons» (getaddrinfo ENOTFOUND')
    expect(error.message).toMatch(`DATABASE_URL: postgresql://postgres.${REF}:***@`)
    expect(error.message).not.toMatch('s3creta')
  })

  it('añade el código cuando el mensaje no lo lleva', () => {
    const fallo = Object.assign(new Error('password authentication failed for user "web_publica"'), { code: '28P01' })
    expect(errorDeConexion('d', 'WEB_PUBLICA_DATABASE_URL', pooler('web_publica', REF), fallo).message).toMatch(
      '(28P01: password authentication failed',
    )
  })
})
