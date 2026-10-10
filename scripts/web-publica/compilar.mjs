/**
 * `npm run build:web-publica` (feature #728): compila la estructura de la
 * web pública (`next build` con `WEB_PUBLICA=1`, ver next.config.ts) y la
 * empaqueta en `dist-web-publica` (`empaquetar.mjs`). Lanzador en Node para
 * poder fijar la variable igual en Windows que en GitHub Actions.
 *
 * Necesita `WEB_PUBLICA_SLUGS` (slugs de los clubes, separados por comas).
 * No lee ninguna base de datos.
 */
import { spawnSync } from 'node:child_process'

const env = { ...process.env, WEB_PUBLICA: '1' }
for (const args of [
  ['node_modules/next/dist/bin/next', 'build'],
  ['scripts/web-publica/empaquetar.mjs', ...process.argv.slice(2)],
]) {
  const { status } = spawnSync(process.execPath, args, { stdio: 'inherit', env })
  if (status !== 0) process.exit(status ?? 1)
}
