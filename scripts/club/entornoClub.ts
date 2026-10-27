/**
 * Entorno de un club (feature #785, análisis #777). Cada club es un proyecto
 * Supabase propio (la app es monoclub) con sus variables en
 * `.env.local.<club>` (plantilla: `.env.club.example`). Lo usan
 * `dev:club`, `migrate:club`, `migrate:clubes` y `esquema:club`
 * (scripts/club/*) — ver docs/CI.md, "Un entorno por club".
 *
 * Antes de arrancar o migrar se comprueba que `NEXT_PUBLIC_SUPABASE_URL`,
 * `DATABASE_URL` y `DATABASE_URL_APP` apuntan al mismo proyecto (mismo
 * `<ref>`): un `.env` con la base de un club y la conexión de la app de otro
 * leería los datos de ese otro club (caso real del análisis #777). Y que
 * `DATABASE_URL_APP` no conecta como dueño (`postgres`): la app iría sin RLS
 * (feature #583).
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from 'dotenv'
import { esHostLocal, urlConTls } from '@/lib/db/conexionSegura'

export const PREFIJO_ENV_CLUB = '.env.local.'

/** Ficheros que `next dev` carga por su cuenta (orden de @next/env). */
export const ENV_QUE_CARGA_NEXT = ['.env.development.local', '.env.local', '.env.development', '.env']

/** `<ref>` de los proyectos de la base local de Supabase (`127.0.0.1`). */
export const REF_LOCAL = 'local'

export class ErrorEntornoClub extends Error {}

export type EntornoClub = {
  nombre: string
  ruta: string
  variables: Record<string, string>
  ref: string
}

const NOMBRE_CLUB = /^[a-z0-9][a-z0-9-]*$/

export function rutaEnvClub(nombre: string, dir = process.cwd()): string {
  return path.join(dir, `${PREFIJO_ENV_CLUB}${nombre}`)
}

/** Clubes con fichero `.env.local.<club>` en `dir`, por orden alfabético. */
export function listarClubes(dir = process.cwd()): string[] {
  return readdirSync(dir)
    .filter((f) => f.startsWith(PREFIJO_ENV_CLUB))
    .map((f) => f.slice(PREFIJO_ENV_CLUB.length))
    .filter((nombre) => NOMBRE_CLUB.test(nombre))
    .sort()
}

/**
 * Proyecto Supabase de una URL de la API (`https://<ref>.supabase.co`) o de
 * una conexión Postgres: pooler (`<usuario>.<ref>@…pooler.supabase.com`) o
 * directa (`db.<ref>.supabase.co`). `REF_LOCAL` para `127.0.0.1`/`localhost`;
 * `null` si no se reconoce.
 */
export function refDeUrl(url: string): string | null {
  const { usuario, host } = partesDeUrl(url)
  if (!host) return null
  if (esHostLocal(host)) return REF_LOCAL
  const directa = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(host)
  if (directa) return directa[1]
  if (host.endsWith('.pooler.supabase.com')) {
    const punto = usuario.indexOf('.')
    return punto > 0 ? usuario.slice(punto + 1) : null
  }
  const api = /^([a-z0-9]+)\.supabase\.co$/.exec(host)
  return api ? api[1] : null
}

/** Usuario de Postgres sin el `.<ref>` del pooler (`app_voleibol.<ref>` → `app_voleibol`). */
export function rolDeUrl(url: string): string {
  const { usuario, host } = partesDeUrl(url)
  return host.endsWith('.pooler.supabase.com') ? usuario.split('.')[0] : usuario
}

/**
 * Usuario y host de una URL a mano, no con `new URL()`: una contraseña sin
 * codificar (`#`, `/`, `?`) rompe el parser. La contraseña es lo que va
 * entre el primer `:` de las credenciales y la última `@`.
 */
function partesDeUrl(url: string): { usuario: string; host: string } {
  const sinEsquema = url.replace(/^[a-z]+:\/\//i, '')
  const arroba = sinEsquema.lastIndexOf('@')
  const credenciales = arroba >= 0 ? sinEsquema.slice(0, arroba) : ''
  const resto = arroba >= 0 ? sinEsquema.slice(arroba + 1) : sinEsquema
  const usuario = decodificar(credenciales.split(':')[0])
  const host = resto.split(/[/:?#]/)[0].toLowerCase()
  return { usuario, host }
}

function decodificar(texto: string): string {
  try {
    return decodeURIComponent(texto)
  } catch {
    return texto
  }
}

/**
 * La misma conexión con usuario y contraseña codificados (`supabase db
 * push --db-url` la exige así). Idempotente: lo ya codificado no cambia.
 */
export function codificarCredenciales(url: string): string {
  const esquema = /^[a-z]+:\/\//i.exec(url)?.[0] ?? ''
  const sinEsquema = url.slice(esquema.length)
  const arroba = sinEsquema.lastIndexOf('@')
  if (arroba < 0) return url
  const credenciales = sinEsquema.slice(0, arroba)
  const dosPuntos = credenciales.indexOf(':')
  const usuario = dosPuntos >= 0 ? credenciales.slice(0, dosPuntos) : credenciales
  const contrasena = dosPuntos >= 0 ? credenciales.slice(dosPuntos + 1) : null
  const codificadas =
    encodeURIComponent(decodificar(usuario)) +
    (contrasena === null ? '' : `:${encodeURIComponent(decodificar(contrasena))}`)
  return `${esquema}${codificadas}@${sinEsquema.slice(arroba + 1)}`
}

/** La URL sin contraseña, para mostrarla por pantalla. */
export function ocultarContrasena(url: string): string {
  return url.replace(/^([a-z]+:\/\/[^:@/]+):.*@/i, '$1:***@')
}

/**
 * Un fallo al conectar (`pool.connect()`/`client.connect()`) como mensaje
 * legible en vez de la traza de Node (pendiente de la feature #786): p. ej.
 * `ENOTFOUND` del pooler por un fallo puntual de DNS, o una contraseña que
 * no coincide.
 */
export function errorDeConexion(club: string, variable: string, url: string, error: unknown): ErrorEntornoClub {
  const { code, message } = error as { code?: string; message?: string }
  // `getaddrinfo ENOTFOUND …` ya lleva el código; `password authentication failed …`, no.
  const detalle = (code && message && !message.includes(code) ? `${code}: ${message}` : message || code) || String(error)
  return new ErrorEntornoClub(
    `No se puede conectar con la base de «${club}» (${detalle}).` +
      `\n  ${variable}: ${ocultarContrasena(url)}` +
      `\n  Revisa la red y ${variable} (usuario, contraseña y host del pooler).`,
  )
}

/**
 * Comprueba que las tres URLs son del mismo proyecto y devuelve su `<ref>`.
 * `DATABASE_URL_APP` solo es obligatoria para arrancar la app (`requerirApp`):
 * para migrar no se usa, y en un club nuevo el rol `app_voleibol` aún no
 * existe hasta aplicar las migraciones. Si está, su `<ref>` se comprueba
 * siempre; que no sea el dueño, solo al arrancar la app.
 */
export function comprobarCoherencia(
  variables: Record<string, string | undefined>,
  { requerirApp }: { requerirApp: boolean },
): string {
  const obligatorias = ['NEXT_PUBLIC_SUPABASE_URL', 'DATABASE_URL', ...(requerirApp ? ['DATABASE_URL_APP'] : [])]
  const faltan = obligatorias.filter((clave) => !variables[clave])
  if (faltan.length > 0) throw new ErrorEntornoClub(`Faltan variables: ${faltan.join(', ')}.`)

  const comprobadas = ['NEXT_PUBLIC_SUPABASE_URL', 'DATABASE_URL', 'DATABASE_URL_APP'].filter((clave) => variables[clave])
  const refs = comprobadas.map((clave) => ({ clave, ref: refDeUrl(variables[clave]!) }))
  const desconocida = refs.find((r) => r.ref === null)
  if (desconocida) {
    throw new ErrorEntornoClub(`${desconocida.clave} no es una URL de Supabase reconocible (ni local).`)
  }
  if (new Set(refs.map((r) => r.ref)).size > 1) {
    const detalle = refs.map((r) => `  ${r.clave} → ${r.ref}`).join('\n')
    throw new ErrorEntornoClub(`Las URLs apuntan a proyectos Supabase distintos:\n${detalle}`)
  }

  const urlApp = variables.DATABASE_URL_APP
  if (requerirApp && urlApp && rolDeUrl(urlApp) === 'postgres') {
    throw new ErrorEntornoClub(
      'DATABASE_URL_APP conecta como dueño (postgres): la app iría sin RLS. ' +
        'Usa el rol app_voleibol (ver .env.club.example).',
    )
  }
  return refs[0].ref!
}

/** Lee `.env.local.<club>` y comprueba su coherencia. */
export function cargarClub(
  nombre: string | undefined,
  { requerirApp, dir = process.cwd() }: { requerirApp: boolean; dir?: string },
): EntornoClub {
  const disponibles = () => {
    const clubes = listarClubes(dir)
    return clubes.length > 0 ? `Clubes disponibles: ${clubes.join(', ')}.` : `No hay ningún ${PREFIJO_ENV_CLUB}<club>.`
  }
  if (!nombre) throw new ErrorEntornoClub(`Indica el club. ${disponibles()}`)
  if (!NOMBRE_CLUB.test(nombre)) {
    throw new ErrorEntornoClub(`Nombre de club no válido: "${nombre}" (minúsculas, números y guiones).`)
  }
  const ruta = rutaEnvClub(nombre, dir)
  if (!existsSync(ruta)) throw new ErrorEntornoClub(`No existe ${path.basename(ruta)}. ${disponibles()}`)

  const variables = parse(readFileSync(ruta))
  try {
    const ref = comprobarCoherencia(variables, { requerirApp })
    return { nombre, ruta, variables, ref }
  } catch (error) {
    if (error instanceof ErrorEntornoClub) {
      throw new ErrorEntornoClub(`${path.basename(ruta)}: ${error.message}`)
    }
    throw error
  }
}

/**
 * Claves de los `.env` que carga `next dev` que el club no define, a `''`.
 * @next/env no pisa una variable ya definida en el proceso, aunque esté
 * vacía: así ninguna se cuela desde `.env.local` (p. ej. un club sin
 * `DATABASE_URL_APP` acabaría con la de otro club).
 */
export function variablesNeutralizadas(
  variablesClub: Record<string, string>,
  dir = process.cwd(),
): Record<string, string> {
  const neutralizadas: Record<string, string> = {}
  for (const fichero of ENV_QUE_CARGA_NEXT) {
    const ruta = path.join(dir, fichero)
    if (!existsSync(ruta)) continue
    for (const clave of Object.keys(parse(readFileSync(ruta)))) {
      if (!(clave in variablesClub)) neutralizadas[clave] = ''
    }
  }
  return neutralizadas
}

/**
 * Variables con las que se lanza el proceso hijo: las del club pisan las de
 * la shell (un `DATABASE_URL` exportado no puede ganar).
 */
export function entornoProceso(
  club: EntornoClub,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  return { ...process.env, ...extra, ...club.variables }
}

/**
 * Variables de `node-pg-migrate` y `supabase db push`: las de
 * `entornoProceso` con `DATABASE_URL` con TLS verificado fuera de local
 * (`urlConTls`). `node-pg-migrate --envPath` no pisa una variable ya
 * definida en el proceso.
 */
export function entornoMigraciones(club: EntornoClub): NodeJS.ProcessEnv {
  return { ...entornoProceso(club), DATABASE_URL: urlConTls(club.variables.DATABASE_URL) }
}

export function describirClub(club: EntornoClub): string {
  const proyecto = club.ref === REF_LOCAL ? 'Supabase local (127.0.0.1)' : `proyecto Supabase ${club.ref}`
  return `Club «${club.nombre}» (${path.basename(club.ruta)}) → ${proyecto}`
}

/**
 * Lanza un binario JS de `node_modules` con el mismo Node, sin shell: las
 * URLs con contraseña no pasan por ningún intérprete de comandos.
 */
export function lanzarNode(binario: string, args: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve, reject) => {
    const hijo = spawn(process.execPath, [path.join(process.cwd(), 'node_modules', binario), ...args], {
      env,
      stdio: 'inherit',
    })
    hijo.on('error', reject)
    hijo.on('exit', (codigo, senal) => resolve(codigo ?? (senal ? 1 : 0)))
  })
}

export const BIN_NODE_PG_MIGRATE = path.join('node-pg-migrate', 'bin', 'node-pg-migrate.js')

/** Ejecuta `main` y convierte un `ErrorEntornoClub` en un mensaje y salida 1. */
export function ejecutar(main: () => Promise<number> | number): void {
  Promise.resolve()
    .then(main)
    .then((codigo) => process.exit(codigo))
    .catch((error) => {
      console.error(error instanceof ErrorEntornoClub ? `✖ ${error.message}` : error)
      process.exit(1)
    })
}
