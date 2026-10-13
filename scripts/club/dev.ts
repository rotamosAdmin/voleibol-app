/**
 * `npm run dev:club -- <club> [opciones de next dev]` (feature #785):
 * `next dev` con las variables de `.env.local.<club>`.
 *
 * Next.js carga `.env.local` igualmente, pero no pisa una variable ya
 * definida en el proceso: ganan las del club. Las que el club no define se
 * pasan vacías (`variablesNeutralizadas`) para que ninguna llegue de
 * `.env.local`, que puede ser de otro club.
 */
import path from 'node:path'
import {
  cargarClub,
  describirClub,
  ejecutar,
  entornoProceso,
  lanzarNode,
  variablesNeutralizadas,
} from './entornoClub'

ejecutar(async () => {
  const [nombre, ...argsNext] = process.argv.slice(2)
  const club = cargarClub(nombre, { requerirApp: true })
  const neutralizadas = variablesNeutralizadas(club.variables)

  console.log(describirClub(club))
  const vacias = Object.keys(neutralizadas)
  if (vacias.length > 0) console.log(`  Sin valor (no están en el club): ${vacias.join(', ')}`)

  return lanzarNode(
    path.join('next', 'dist', 'bin', 'next'),
    ['dev', ...argsNext],
    entornoProceso(club, neutralizadas),
  )
})
