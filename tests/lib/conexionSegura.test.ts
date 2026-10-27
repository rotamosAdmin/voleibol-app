import { describe, it, expect, vi, beforeEach } from 'vitest'

// Techdebt #1034: TLS verificado hacia Postgres fuera de local. El
// certificado real se comprueba en conexionesPostgresConTls.test.ts; aquí se
// sustituye para probar la decisión sin depender de él.
const leerFichero = vi.hoisted(() => vi.fn())
vi.mock('node:fs', async (original) => ({ ...(await original<typeof import('node:fs')>()), readFileSync: leerFichero }))

const POOLER = 'postgresql://app_voleibol.abcd:se?cre#ta@aws-1-eu-west-1.pooler.supabase.com:6543/postgres'

async function modulo() {
  vi.resetModules()
  return import('@/lib/db/conexionSegura')
}

beforeEach(() => {
  leerFichero.mockReset()
  leerFichero.mockReturnValue('-----BEGIN CERTIFICATE-----\nCA\n-----END CERTIFICATE-----\n')
})

describe('hostDeUrl', () => {
  it('saca el host aunque la contraseña lleve caracteres sin codificar', async () => {
    const { hostDeUrl } = await modulo()
    expect(hostDeUrl(POOLER)).toBe('aws-1-eu-west-1.pooler.supabase.com')
    expect(hostDeUrl('postgresql://postgres:postgres@127.0.0.1:54322/postgres')).toBe('127.0.0.1')
    expect(hostDeUrl('postgres://u:p@[::1]:5432/db')).toBe('::1')
  })
})

describe('opcionesConexion', () => {
  it.each([
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    'postgresql://app_voleibol:app_voleibol@localhost:54322/postgres',
    'postgres://u:p@[::1]:5432/db',
  ])('en local va sin TLS y no lee el certificado: %s', async (url) => {
    const { opcionesConexion } = await modulo()
    expect(opcionesConexion(url)).toEqual({ connectionString: url, ssl: false })
    expect(leerFichero).not.toHaveBeenCalled()
  })

  it('sin URL (build, tests de componentes) no falla ni lee el certificado', async () => {
    const { opcionesConexion } = await modulo()
    expect(opcionesConexion(undefined)).toEqual({ connectionString: undefined, ssl: false })
    expect(leerFichero).not.toHaveBeenCalled()
  })

  it('fuera de local, TLS con la CA de Supabase y verificando el servidor', async () => {
    const { opcionesConexion, RUTA_CA_SUPABASE } = await modulo()
    expect(opcionesConexion(POOLER)).toEqual({
      connectionString: POOLER,
      ssl: { ca: expect.stringContaining('BEGIN CERTIFICATE'), rejectUnauthorized: true },
    })
    expect(leerFichero).toHaveBeenCalledWith(RUTA_CA_SUPABASE, 'utf8')
  })

  it('sin el certificado, fuera de local falla con un error claro', async () => {
    leerFichero.mockImplementation(() => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    })
    const { opcionesConexion } = await modulo()
    expect(() => opcionesConexion(POOLER)).toThrow(/certificados\/supabase-ca\.crt/)
  })

  it.each(['?sslmode=disable', '?ssl=false', '?sslmode=require&application_name=x', '?application_name=x&sslrootcert=/tmp/ca'])(
    'rechaza una URL remota con parámetros de SSL (%s): pisarían la opción ssl',
    async (parametros) => {
      const { opcionesConexion } = await modulo()
      expect(() => opcionesConexion(`${POOLER}${parametros}`)).toThrow(/parámetros de SSL/)
    },
  )
})

describe('urlConTls', () => {
  it('en local devuelve la URL tal cual', async () => {
    const { urlConTls } = await modulo()
    const local = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
    expect(urlConTls(local)).toBe(local)
  })

  it('fuera de local añade sslmode=verify-full y la CA (sin confundir el ? de la contraseña)', async () => {
    const { urlConTls, RUTA_CA_SUPABASE } = await modulo()
    expect(urlConTls(POOLER)).toBe(`${POOLER}?sslmode=verify-full&sslrootcert=${encodeURIComponent(RUTA_CA_SUPABASE)}`)
    expect(urlConTls(`${POOLER}?application_name=x`)).toBe(
      `${POOLER}?application_name=x&sslmode=verify-full&sslrootcert=${encodeURIComponent(RUTA_CA_SUPABASE)}`,
    )
  })

  it('sin el certificado falla antes de lanzar las migraciones', async () => {
    leerFichero.mockImplementation(() => {
      throw new Error('ENOENT')
    })
    const { urlConTls } = await modulo()
    expect(() => urlConTls(POOLER)).toThrow(/certificados\/supabase-ca\.crt/)
  })
})
