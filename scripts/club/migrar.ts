/**
 * Migraciones por club (feature #785) con `node-pg-migrate`:
 *
 *   npm run migrate:club -- <club> [down] [--dry-run]
 *   npm run migrate:clubes -- --dry-run
 *
 * `migrate:club` aplica (`up`, por defecto) o revierte la última (`down`) en
 * la base de `.env.local.<club>`; `--dry-run` solo lista lo pendiente.
 * `migrate:clubes` lista lo pendiente en todos los clubes y solo admite
 * `--dry-run`: para aplicar, club a club.
 *
 * `DATABASE_URL` sale siempre del fichero del club, aunque la shell tenga
 * otra exportada. `npm run migrate` a secas ya no existe (aplicaba en lo que
 * apuntara `.env.local`, normalmente Producción — docs/CI.md).
 */
import {
  BIN_NODE_PG_MIGRATE,
  cargarClub,
  describirClub,
  ejecutar,
  entornoMigraciones,
  ErrorEntornoClub,
  lanzarNode,
  listarClubes,
  ocultarContrasena,
  type EntornoClub,
} from './entornoClub'

const USO = 'Uso: npm run migrate:club -- <club> [up|down] [--dry-run] · npm run migrate:clubes -- --dry-run'

function migrar(club: EntornoClub, direccion: 'up' | 'down', dryRun: boolean): Promise<number> {
  console.log(describirClub(club))
  console.log(`  DATABASE_URL: ${ocultarContrasena(club.variables.DATABASE_URL)}`)
  console.log(`  node-pg-migrate ${direccion}${dryRun ? ' --dry-run' : ''}`)
  return lanzarNode(
    BIN_NODE_PG_MIGRATE,
    [direccion, '--envPath', club.ruta, ...(dryRun ? ['--dry-run'] : [])],
    entornoMigraciones(club),
  )
}

ejecutar(async () => {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const posicionales = args.filter((a) => a !== '--dry-run')

  if (posicionales[0] === '--todos') {
    if (!dryRun) {
      throw new ErrorEntornoClub(`migrate:clubes solo lista lo pendiente (--dry-run); para aplicar, club a club.\n${USO}`)
    }
    const clubes = listarClubes()
    if (clubes.length === 0) throw new ErrorEntornoClub('No hay ningún .env.local.<club>.')
    const fallidos: string[] = []
    for (const nombre of clubes) {
      console.log('')
      try {
        if ((await migrar(cargarClub(nombre, { requerirApp: false }), 'up', true)) !== 0) fallidos.push(nombre)
      } catch (error) {
        if (!(error instanceof ErrorEntornoClub)) throw error
        console.error(`✖ ${error.message}`)
        fallidos.push(nombre)
      }
    }
    if (fallidos.length > 0) console.error(`\n✖ Con errores: ${fallidos.join(', ')}`)
    return fallidos.length > 0 ? 1 : 0
  }

  const [nombre, direccion = 'up', ...sobran] = posicionales
  if ((direccion !== 'up' && direccion !== 'down') || sobran.length > 0) throw new ErrorEntornoClub(USO)
  return migrar(cargarClub(nombre, { requerirApp: false }), direccion, dryRun)
})
