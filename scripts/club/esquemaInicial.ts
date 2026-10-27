/**
 * `npm run esquema:club -- <club> [--dry-run]` (feature #785): monta el
 * esquema en la base **vacía** de un club nuevo, por el mismo camino que
 * GitHub Actions (docs/CI.md, "La migración baseline en una base nueva"):
 *
 *   1. `supabase db push --db-url` — aplica `supabase/migrations/*`
 *      (congelado desde la techdebt #157), sin seed;
 *   2. `node-pg-migrate up <baseline> --fake`;
 *   3. `node-pg-migrate up`.
 *
 * La baseline no puede ejecutarse de verdad en una base vacía: le falta el
 * trigger `al_crear_usuario` sobre `auth.users` (el volcado solo recogió
 * `public`) y la migración que lo retira hace `DROP TRIGGER` sin `IF EXISTS`.
 *
 * Se niega si la base ya tiene tablas en `public` o la tabla `pgmigrations`.
 * Con `--dry-run` comprueba eso, lanza `supabase db push --dry-run` y no
 * aplica nada.
 */
import path from 'node:path'
import { Client } from 'pg'
import { opcionesConexion } from '@/lib/db/conexionSegura'
import {
  BIN_NODE_PG_MIGRATE,
  cargarClub,
  codificarCredenciales,
  describirClub,
  ejecutar,
  entornoMigraciones,
  ErrorEntornoClub,
  errorDeConexion,
  lanzarNode,
  ocultarContrasena,
} from './entornoClub'

const BASELINE = '1788816471901_baseline-esquema-actual'
const BIN_SUPABASE = path.join('supabase', 'dist', 'supabase.js')

async function tablasEnPublic(club: string, databaseUrl: string): Promise<string[]> {
  const cliente = new Client(opcionesConexion(databaseUrl))
  await cliente.connect().catch((error: unknown) => {
    throw errorDeConexion(club, 'DATABASE_URL', databaseUrl, error)
  })
  try {
    const { rows } = await cliente.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' order by tablename`,
    )
    return rows.map((r) => r.tablename)
  } finally {
    await cliente.end()
  }
}

function paso(texto: string) {
  console.log(`\n▶ ${texto}`)
}

ejecutar(async () => {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const [nombre, ...sobran] = args.filter((a) => a !== '--dry-run')
  if (sobran.length > 0) throw new ErrorEntornoClub('Uso: npm run esquema:club -- <club> [--dry-run]')

  const club = cargarClub(nombre, { requerirApp: false })
  const databaseUrl = club.variables.DATABASE_URL
  const env = entornoMigraciones(club)
  console.log(describirClub(club))
  console.log(`  DATABASE_URL: ${ocultarContrasena(databaseUrl)}`)

  const tablas = await tablasEnPublic(club.nombre, databaseUrl)
  if (tablas.length > 0) {
    const muestra = tablas.slice(0, 5).join(', ') + (tablas.length > 5 ? ', …' : '')
    throw new ErrorEntornoClub(
      `La base no está vacía (${tablas.length} tablas en public: ${muestra}). ` +
        `esquema:club es solo para un club nuevo; para ponerla al día: npm run migrate:club -- ${club.nombre}`,
    )
  }
  console.log('  Base vacía: sin tablas en public.')

  paso(`supabase db push${dryRun ? ' --dry-run' : ''} (supabase/migrations/*)`)
  const push = await lanzarNode(
    BIN_SUPABASE,
    ['db', 'push', '--db-url', codificarCredenciales(env.DATABASE_URL!), ...(dryRun ? ['--dry-run'] : [])],
    env,
  )
  if (push !== 0) return push

  if (dryRun) {
    console.log(
      `\nDespués (sin --dry-run): node-pg-migrate up ${BASELINE} --fake y node-pg-migrate up.` +
        '\nNada aplicado.',
    )
    return 0
  }

  paso(`node-pg-migrate up ${BASELINE} --fake`)
  const fake = await lanzarNode(BIN_NODE_PG_MIGRATE, ['up', BASELINE, '--fake', '--envPath', club.ruta], env)
  if (fake !== 0) return fake

  paso('node-pg-migrate up')
  const up = await lanzarNode(BIN_NODE_PG_MIGRATE, ['up', '--envPath', club.ruta], env)
  if (up !== 0) return up

  console.log(
    '\n✔ Esquema montado. Falta, desde el SQL Editor de Supabase (docs/CI.md):' +
      "\n  ALTER ROLE app_voleibol WITH LOGIN PASSWORD '<secreta>';" +
      "\n  ALTER ROLE web_publica WITH LOGIN PASSWORD '<secreta>';  -- solo si el club publica su web" +
      `\ny DATABASE_URL_APP en ${path.basename(club.ruta)} con el usuario app_voleibol.${club.ref} (ver .env.club.example).`,
  )
  return 0
})
