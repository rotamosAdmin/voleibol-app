/**
 * Paquete de la estructura de la web pública (feature #728): copia de
 * `.next-web-publica` (salida de `next build` con `WEB_PUBLICA=1`) solo lo
 * que se publica en GitHub Pages — `_next/`, `404.html` y la carpeta de cada
 * club de `WEB_PUBLICA_SLUGS` — más `.nojekyll` (sin él, GitHub Pages
 * ignora `_next/` por empezar por `_`). Next copia también todo `public/`
 * (los logos que sirve la app): eso no se publica.
 *
 * Uso: `node scripts/web-publica/empaquetar.mjs [salida]` (por defecto
 * `dist-web-publica`). No toca `datos.json` ni los escudos que ya haya en
 * la salida: los escribe `generarDatos.ts`.
 *
 * A cada HTML le pone su CSP en un `<meta>` (techdebt #1036, `csp.mjs`);
 * `connect-src` admite las `appUrl` de `WEB_PUBLICA_CLUBES` (contador de
 * visitas), así que un club nuevo o una `appUrl` distinta pide recompilar la
 * estructura (workflow con «estructura»).
 */
import { copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { conCspEnHtml, origenesDeApps } from './csp.mjs'

const ORIGEN = '.next-web-publica'
const salida = path.resolve(process.argv[2] ?? 'dist-web-publica')
const slugs = (process.env.WEB_PUBLICA_SLUGS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

if (slugs.length === 0) {
  console.error('Falta WEB_PUBLICA_SLUGS.')
  process.exit(1)
}

/**
 * Lo que escribe `generarDatos.ts` en la carpeta de un club (datos, escudos
 * e iconos — feature #810 —, logotipos de patrocinadores — bugfix #823 —;
 * `FICHERO_*_WEB_PUBLICA` y `CARPETA_PATROCINADORES_WEB_PUBLICA` de
 * lib/webPublica/formato.ts): el empaquetado no lo toca.
 */
const DATOS_DEL_CLUB = new Set(['datos.json', 'escudos', 'escudo-club.png', 'favicon.png', 'apple-touch-icon.png', 'patrocinadores'])

await mkdir(salida, { recursive: true })

await rm(path.join(salida, '_next'), { recursive: true, force: true })
await cp(path.join(ORIGEN, '_next'), path.join(salida, '_next'), { recursive: true })
await cp(path.join(ORIGEN, '404.html'), path.join(salida, '404.html'))
await writeFile(path.join(salida, '.nojekyll'), '')

for (const slug of slugs) {
  const origen = path.join(ORIGEN, slug)
  const destino = path.join(salida, slug)
  await stat(origen)
  await mkdir(destino, { recursive: true })
  for (const entrada of await readdir(destino)) {
    if (!DATOS_DEL_CLUB.has(entrada)) await rm(path.join(destino, entrada), { recursive: true, force: true })
  }
  await cp(origen, destino, { recursive: true })
}

/**
 * Next 16 escribe los ficheros de precarga de cada segmento en subcarpetas
 * (`__next.$d$club/__PAGE__.txt`), pero el navegador los pide con el nombre
 * plano (`__next.$d$club.__PAGE__.txt`): sin un servidor que lo traduzca,
 * GitHub Pages devuelve 404 y cada cambio de pestaña o de semana recarga la
 * página entera. Se añade una copia con el nombre plano junto a cada uno.
 */
async function aplanarPrecargas(carpeta) {
  for (const entrada of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = path.join(carpeta, entrada.name)
    if (!entrada.isDirectory()) continue
    if (entrada.name.startsWith('__next.')) {
      for (const fichero of await listarFicheros(ruta)) {
        const plano = [entrada.name, ...path.relative(ruta, fichero).split(path.sep)].join('.')
        await copyFile(fichero, path.join(carpeta, plano))
      }
    } else {
      await aplanarPrecargas(ruta)
    }
  }
}

async function listarFicheros(carpeta) {
  const ficheros = []
  for (const entrada of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = path.join(carpeta, entrada.name)
    if (entrada.isDirectory()) ficheros.push(...(await listarFicheros(ruta)))
    else ficheros.push(ruta)
  }
  return ficheros
}

for (const slug of slugs) await aplanarPrecargas(path.join(salida, slug))

const origenesApps = origenesDeApps(process.env.WEB_PUBLICA_CLUBES)
const paginasHtml = [path.join(salida, '404.html')]
for (const slug of slugs) {
  paginasHtml.push(...(await listarFicheros(path.join(salida, slug))).filter((ruta) => ruta.endsWith('.html')))
}
for (const ruta of paginasHtml) {
  await writeFile(ruta, conCspEnHtml(await readFile(ruta, 'utf8'), origenesApps))
}

console.log(`Estructura de la web pública en ${salida} (${slugs.join(', ')}).`)
