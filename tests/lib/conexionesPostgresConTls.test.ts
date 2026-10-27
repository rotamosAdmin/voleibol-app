import { describe, it, expect } from 'vitest'
import { X509Certificate } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parse } from 'pg-connection-string'
import { RUTA_CA_SUPABASE, urlConTls } from '@/lib/db/conexionSegura'

// Techdebt #1034: toda conexión a Postgres fuera de local va con TLS
// verificando el certificado contra la CA de Supabase, decidido en un solo
// sitio (lib/db/conexionSegura.ts). Ver docs/ARCHITECTURE.md §«Conexión a
// Postgres con TLS».

const RAIZ = process.cwd()
const CARPETAS = ['app', 'lib', 'components', 'layout', 'scripts']
const COMUN = 'lib/db/conexionSegura.ts'

function ficheros(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return entrada.name === 'node_modules' ? [] : ficheros(ruta)
    return /\.(ts|tsx|mjs|js|sh)$/.test(entrada.name) ? [ruta] : []
  })
}

const codigo = CARPETAS.flatMap((c) => ficheros(join(RAIZ, c))).map((ruta) => ({
  ruta: relative(RAIZ, ruta).replaceAll('\\', '/'),
  texto: readFileSync(ruta, 'utf8'),
}))

const COMENTARIO = /^\s*(\/\/|\*|\/\*|#)/

/** Líneas de código (no comentarios) que casan con `patron`. */
function lineasQueCasan(patron: RegExp, excluir: string[] = []): string[] {
  return codigo
    .filter(({ ruta }) => !excluir.includes(ruta))
    .flatMap(({ ruta, texto }) =>
      texto
        .split(/\r?\n/)
        .flatMap((linea, i) => (!COMENTARIO.test(linea) && patron.test(linea) ? [`${ruta}:${i + 1}: ${linea.trim()}`] : [])),
    )
}

describe('conexiones a Postgres con TLS', () => {
  it('todo Pool/Client de pg se crea con opcionesConexion()', () => {
    // Sobre el texto entero: el objeto de opciones puede abrirse en otra línea.
    const creaciones = codigo.flatMap(({ ruta, texto }) =>
      [...texto.matchAll(/new\s+(?:pg\.)?(?:Pool|Client)\s*\(/g)].map((m) => ({
        donde: `${ruta}:${texto.slice(0, m.index).split('\n').length}`,
        resto: texto.slice(m.index),
      })),
    )
    expect(creaciones.length).toBeGreaterThan(0)
    const sinComun = creaciones
      .filter(({ resto }) => !/^new\s+(?:pg\.)?(?:Pool|Client)\s*\(\s*(?:\{\s*\.\.\.)?opcionesConexion\(/.test(resto))
      .map(({ donde }) => donde)
    expect(sinComun).toEqual([])
  })

  it('nadie más pasa connectionString ni desactiva la verificación', () => {
    expect(lineasQueCasan(/connectionString\s*:/, [COMUN])).toEqual([])
    expect(lineasQueCasan(/rejectUnauthorized\s*:\s*false|sslmode=(disable|allow|prefer|require)\b|no-verify/)).toEqual([])
  })

  it('las migraciones (node-pg-migrate, supabase db push) reciben la URL con TLS', () => {
    for (const script of ['scripts/club/migrar.ts', 'scripts/club/esquemaInicial.ts']) {
      const texto = readFileSync(join(RAIZ, script), 'utf8')
      expect(texto, script).toContain('entornoMigraciones(club)')
      expect(texto, script).not.toMatch(/entornoProceso\(/)
    }
  })

  it('las copias (pg_dump/psql) exigen verify-full con la CA de Supabase', () => {
    const copiar = readFileSync(join(RAIZ, 'scripts/copia-seguridad/copiar.sh'), 'utf8')
    expect(copiar).toMatch(/^export PGSSLMODE=verify-full$/m)
    expect(copiar).toMatch(/^export PGSSLROOTCERT="\$ca_supabase"$/m)
    expect(copiar).toContain('certificados/supabase-ca.crt')
  })

  it('el build de la app incluye la CA (se lee con fs, el trazado no la ve)', () => {
    const config = readFileSync(join(RAIZ, 'next.config.ts'), 'utf8')
    expect(config).toMatch(/outputFileTracingIncludes:\s*\{\s*"\*\*":\s*\["\.\/certificados\/supabase-ca\.crt"\]/)
  })

  it('la CA de Supabase está en el repositorio y es un certificado de CA válido', () => {
    expect(existsSync(RUTA_CA_SUPABASE), 'falta certificados/supabase-ca.crt (docs/CI.md §«Conexión TLS a Postgres»)').toBe(true)
    const pem = readFileSync(RUTA_CA_SUPABASE, 'utf8')
    const certificados = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []
    expect(certificados.length).toBeGreaterThan(0)
    for (const certificado of certificados) {
      const x509 = new X509Certificate(certificado)
      expect(x509.ca, x509.subject).toBe(true)
      expect(new Date(x509.validTo).getTime(), `${x509.subject} caduca el ${x509.validTo}`).toBeGreaterThan(Date.now())
    }
  })

  it('pg entiende la URL de las migraciones como TLS verificado con esa CA', () => {
    const ssl = parse(urlConTls('postgresql://u:p@aws-1-eu-west-1.pooler.supabase.com:5432/postgres')).ssl
    expect(ssl).toMatchObject({ ca: readFileSync(RUTA_CA_SUPABASE, 'utf8') })
    expect(ssl).not.toHaveProperty('rejectUnauthorized', false)
    expect(ssl).not.toHaveProperty('checkServerIdentity')
  })
})
