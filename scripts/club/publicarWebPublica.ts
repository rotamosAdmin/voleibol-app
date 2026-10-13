/**
 * `npm run web-publica:clubes [-- --subir]` (feature #793): publica la web
 * pública de todos los clubes que la declaran en su `.env.local.<club>`
 * (`WEB_PUBLICA_SLUG` + `WEB_PUBLICA_DATABASE_URL`, ver `webPublica.ts`).
 *
 *   1. lista los clubes con y sin web pública y valida cada uno (aborta si
 *      alguno está mal: el secreto debe llevarlos todos);
 *   2. lee de cada base, en solo lectura y con el rol `web_publica` — el
 *      mismo acceso que tendrá el workflow —, lo que se publicaría;
 *   3. con `--subir`, tras confirmar, reescribe el secreto
 *      `WEB_PUBLICA_CLUBES` con `gh secret set` (por la entrada estándar: las
 *      contraseñas nunca salen por pantalla ni en la línea de comandos) y
 *      ofrece lanzar «Publicar web pública» con «estructura», necesaria la
 *      primera vez que se publica un club (docs/INSTALACION_CLUB.md §9).
 *
 * No escribe en ninguna base de datos.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface, type Interface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Client } from 'pg'
import { obtenerDatosWebPublica } from '@/lib/webPublica/obtenerDatosWebPublica'
import { ejecutar, ErrorEntornoClub, errorDeConexion } from './entornoClub'
import { leerClubesWebPublica, secretoWebPublica, urlWebPublica, type ClubWebPublica } from './webPublica'

const USO = 'Uso: npm run web-publica:clubes [-- --subir]'
const SECRETO = 'WEB_PUBLICA_CLUBES'
const WORKFLOW = 'publicar-web-publica.yml'
/** Donde lo instala el instalador de GitHub CLI en Windows, por si no está en el PATH. */
const GH_WINDOWS = 'C:\\Program Files\\GitHub CLI\\gh.exe'

async function confirmar(rl: Interface, pregunta: string): Promise<boolean> {
  const respuesta = (await rl.question(`${pregunta} (s/N) `)).trim().toLowerCase()
  return respuesta === 's' || respuesta === 'si' || respuesta === 'sí'
}

/** Lo que el workflow publicaría del club, leído como lo leerá él. */
async function resumirClub(web: ClubWebPublica): Promise<string> {
  const cliente = new Client({ connectionString: web.databaseUrl })
  try {
    await cliente.connect().catch((error: unknown) => {
      throw errorDeConexion(web.club, 'WEB_PUBLICA_DATABASE_URL', web.databaseUrl, error)
    })
    await cliente.query('begin read only')
    const { datos } = await obtenerDatosWebPublica(cliente, null)
    await cliente.query('commit')
    return (
      `${datos.club.nombre} · temporada ${datos.temporadaNombre ?? '—'} · ${datos.equipos.length} equipos,` +
      ` ${datos.partidos.length} partidos, ${datos.clasificaciones.length} clasificaciones`
    )
  } catch (error) {
    if (error instanceof ErrorEntornoClub) throw error
    throw new ErrorEntornoClub(
      `No se pueden leer las vistas web_publica_* de «${web.club}»: ${(error as Error).message}` +
        '\n  ¿Está la base al día? (npm run migrate:club -- <club> --dry-run)',
    )
  } finally {
    await cliente.end().catch(() => {})
  }
}

/** Ejecuta `gh` con `entrada` por stdin; prueba la ruta de Windows si no está en el PATH. */
function gh(args: string[], entrada?: string): Promise<number> {
  const lanzar = (binario: string) =>
    new Promise<number>((resolve, reject) => {
      const hijo = spawn(binario, args, { stdio: [entrada === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] })
      hijo.on('error', reject)
      hijo.on('exit', (codigo, senal) => resolve(codigo ?? (senal ? 1 : 0)))
      if (entrada !== undefined) hijo.stdin!.end(entrada)
    })
  return lanzar('gh').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' && process.platform === 'win32' && existsSync(GH_WINDOWS)) return lanzar(GH_WINDOWS)
    if (error.code === 'ENOENT') {
      throw new ErrorEntornoClub('No se encuentra GitHub CLI (gh): instálalo y haz «gh auth login».')
    }
    throw error
  })
}

ejecutar(async () => {
  const args = process.argv.slice(2)
  const subir = args.includes('--subir')
  if (args.some((a) => a !== '--subir')) throw new ErrorEntornoClub(USO)

  const { publicados, sinWeb, errores } = leerClubesWebPublica()
  console.log('Clubes con web pública')
  for (const web of publicados) console.log(`  ${web.club.padEnd(16)} ${urlWebPublica(web.slug)}`)
  if (publicados.length === 0) console.log('  (ninguno)')
  if (sinWeb.length > 0) console.log(`Sin web pública: ${sinWeb.join(', ')}`)
  if (errores.length > 0) {
    throw new ErrorEntornoClub(
      `Corrige estos clubes antes de publicar (el secreto debe llevarlos todos):\n  ${errores.map((e) => e.mensaje).join('\n  ')}`,
    )
  }
  if (publicados.length === 0) {
    throw new ErrorEntornoClub(
      'Ningún .env.local.<club> define WEB_PUBLICA_SLUG y WEB_PUBLICA_DATABASE_URL (ver .env.club.example).',
    )
  }

  console.log('\nLo que se publicaría (leído con el rol web_publica)')
  const fallos: string[] = []
  for (const web of publicados) {
    try {
      console.log(`  ✔ ${web.slug}: ${await resumirClub(web)}`)
    } catch (error) {
      if (!(error instanceof ErrorEntornoClub)) throw error
      console.log(`  ✖ ${web.slug}: ${error.message}`)
      fallos.push(web.slug)
    }
  }
  if (fallos.length > 0) throw new ErrorEntornoClub(`Sin acceso a: ${fallos.join(', ')}. No se ha subido nada.`)

  if (!subir) {
    console.log(`\nTodo correcto. Para reescribir el secreto ${SECRETO} y publicar: npm run web-publica:clubes -- --subir`)
    return 0
  }

  const rl = createInterface({ input: stdin, output: stdout })
  try {
    console.log(
      `\nEl secreto ${SECRETO} de GitHub se sustituye entero por estos ${publicados.length} clubes:` +
        ` ${publicados.map((p) => p.slug).join(', ')}.` +
        '\nUn club que ya se publicaba y no esté en la lista dejará de publicarse.',
    )
    if (!(await confirmar(rl, `¿Reescribir ${SECRETO}?`))) {
      console.log('Cancelado. Nada subido.')
      return 1
    }
    if ((await gh(['secret', 'set', SECRETO], secretoWebPublica(publicados))) !== 0) {
      throw new ErrorEntornoClub(`gh no ha podido reescribir ${SECRETO}: el secreto sigue como estaba.`)
    }
    console.log(`✔ ${SECRETO} actualizado.`)

    console.log(
      '\nUn club nuevo necesita una publicación con «estructura» (sus páginas): las programadas solo publican datos.',
    )
    if (!(await confirmar(rl, '¿Lanzar ahora «Publicar web pública» con estructura?'))) {
      console.log(`Sin lanzar. Se publicará en la próxima ejecución programada (solo datos): un club nuevo dará 404 hasta` +
        ' lanzarla a mano con «estructura» (GitHub → Actions).')
      return 0
    }
    if ((await gh(['workflow', 'run', WORKFLOW, '-f', 'estructura=true'])) !== 0) {
      throw new ErrorEntornoClub('gh no ha podido lanzar el workflow: lánzalo a mano (GitHub → Actions) con «estructura».')
    }
    console.log(
      '✔ Workflow lanzado. Síguelo en GitHub → Actions («Publicar web pública»); al acabar en verde, GitHub Pages' +
        ` tarda un par de minutos en servir:\n  ${publicados.map((p) => urlWebPublica(p.slug)).join('\n  ')}`,
    )
    return 0
  } finally {
    rl.close()
  }
})
