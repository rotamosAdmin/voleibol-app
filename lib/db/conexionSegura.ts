import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { ClientConfig } from 'pg'

// Toda conexión a Postgres (la app, los scripts de club, la web pública y las
// migraciones) sale de aquí: con TLS verificando el certificado del servidor
// contra la CA de Supabase, salvo la base local (Supabase CLI y CI, sin TLS).
// La decisión va por el host, nunca por una variable: no hay forma de
// desactivar la verificación fuera de local. Ver docs/ARCHITECTURE.md
// §«Conexión a Postgres con TLS».

/**
 * CA de los proyectos de Supabase (Database › Settings › SSL Configuration ›
 * «Download certificate»). Es pública: va en el repositorio. Si dos clubes
 * tuvieran CA distintas, el fichero las lleva concatenadas.
 */
export const RUTA_CA_SUPABASE = path.join(process.cwd(), 'certificados', 'supabase-ca.crt')

const HOSTS_LOCALES = new Set(['127.0.0.1', 'localhost', '::1'])

/**
 * Host de una URL de Postgres, a mano y no con `new URL()`: una contraseña sin
 * codificar (`#`, `/`, `?`) rompe el parser. `''` si no lleva host.
 */
export function hostDeUrl(url: string): string {
  const resto = trasCredenciales(url)
  if (resto.startsWith('[')) return resto.slice(1, resto.indexOf(']')).toLowerCase()
  return resto.split(/[/:?#]/)[0].toLowerCase()
}

/** Lo que va detrás de usuario y contraseña: host, puerto, base y parámetros. */
function trasCredenciales(url: string): string {
  const sinEsquema = url.replace(/^[a-z]+:\/\//i, '')
  return sinEsquema.slice(sinEsquema.lastIndexOf('@') + 1)
}

export function esHostLocal(host: string): boolean {
  return HOSTS_LOCALES.has(host)
}

let caSupabase: string | undefined

function leerCaSupabase(): string {
  if (caSupabase === undefined) {
    try {
      caSupabase = readFileSync(RUTA_CA_SUPABASE, 'utf8')
    } catch {
      throw new Error(
        'Falta certificados/supabase-ca.crt (CA de Supabase): sin él no se puede verificar la conexión TLS a Postgres. Ver docs/CI.md §«Conexión TLS a Postgres».',
      )
    }
  }
  return caSupabase
}

// `pg` deja que los parámetros de la URL pisen la opción `ssl`: una URL con
// `sslmode=disable` desactivaría el TLS en silencio.
const PARAMETRO_SSL = /[?&](ssl|sslmode|sslrootcert|sslcert|sslkey|sslnegotiation|uselibpqcompat)=/i

function comprobarSinParametrosSsl(url: string): void {
  if (PARAMETRO_SSL.test(trasCredenciales(url))) {
    throw new Error(
      `La URL de Postgres de ${hostDeUrl(url)} lleva parámetros de SSL: quítalos, el TLS lo decide lib/db/conexionSegura.ts.`,
    )
  }
}

/**
 * Opciones de un `Pool`/`Client` de `pg` para `connectionString`: en local,
 * sin TLS; en cualquier otro host, TLS con la CA de Supabase y comprobando el
 * nombre del servidor. Sin URL (build, tests de componentes) no lee nada: la
 * falta de la variable se detecta al conectar.
 */
export function opcionesConexion(connectionString: string | undefined): Pick<ClientConfig, 'connectionString' | 'ssl'> {
  if (!connectionString || esHostLocal(hostDeUrl(connectionString))) {
    return { connectionString, ssl: false }
  }
  comprobarSinParametrosSsl(connectionString)
  return { connectionString, ssl: { ca: leerCaSupabase(), rejectUnauthorized: true } }
}

/**
 * La misma conexión como URL, para lo que no acepta opciones de `pg`
 * (`node-pg-migrate`, `supabase db push`): `sslmode=verify-full` con la CA de
 * Supabase fuera de local, igual que `opcionesConexion`.
 */
export function urlConTls(connectionString: string): string {
  if (esHostLocal(hostDeUrl(connectionString))) return connectionString
  comprobarSinParametrosSsl(connectionString)
  leerCaSupabase()
  const separador = trasCredenciales(connectionString).includes('?') ? '&' : '?'
  return `${connectionString}${separador}sslmode=verify-full&sslrootcert=${encodeURIComponent(RUTA_CA_SUPABASE)}`
}
