/**
 * `npm run copias:clubes [-- --subir]` (techdebt #903): configura la copia de
 * seguridad diaria de todos los clubes que la declaran en su
 * `.env.local.<club>` (`COPIA_DATABASE_URL` + clave S3 de Storage, ver
 * `copiaSeguridad.ts`).
 *
 *   1. lista los clubes con y sin copia y valida cada uno (aborta si alguno
 *      está mal: el secreto debe llevarlos todos);
 *   2. conecta con cada base con el rol `copia_seguridad` — el mismo acceso
 *      que tendrá el workflow — y comprueba que salta RLS y lee todas las
 *      tablas de `public`;
 *   3. con `--subir`, tras confirmar, reescribe el secreto `COPIAS_CLUBES`
 *      con `gh secret set` y ofrece lanzar «Copia de seguridad» para
 *      probarla (docs/CI.md §"Copias de seguridad").
 *
 * La clave S3 no se comprueba aquí (haría falta firmar peticiones S3): la
 * prueba la primera ejecución del workflow. No escribe en ninguna base.
 */
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Client } from 'pg'
import { opcionesConexion } from '@/lib/db/conexionSegura'
import { ejecutar, ErrorEntornoClub, errorDeConexion } from './entornoClub'
import { leerClubesCopia, secretoCopias, type ClubCopia } from './copiaSeguridad'
import { confirmar, gh } from './github'

const USO = 'Uso: npm run copias:clubes [-- --subir]'
const SECRETO = 'COPIAS_CLUBES'
const WORKFLOW = 'copia-seguridad.yml'

/** Lo que el workflow podría copiar del club, leído como lo leerá él. */
async function resumirClub(copia: ClubCopia): Promise<string> {
  const cliente = new Client(opcionesConexion(copia.databaseUrl))
  try {
    await cliente.connect().catch((error: unknown) => {
      throw errorDeConexion(copia.club, 'COPIA_DATABASE_URL', copia.databaseUrl, error)
    })
    await cliente.query('begin read only')
    const { rows } = await cliente.query<{ bypass: boolean; tablas: number; sin_lectura: string[] }>(
      `select (select rolbypassrls from pg_roles where rolname = current_user) as bypass,
              count(*)::int as tablas,
              coalesce(array_agg(tablename::text) filter (where not has_table_privilege(format('public.%I', tablename), 'SELECT')), '{}') as sin_lectura
         from pg_tables where schemaname = 'public'`,
    )
    const { rows: version } = await cliente.query<{ name: string }>(
      'select name from public.pgmigrations order by run_on desc, id desc limit 1',
    )
    await cliente.query('commit')
    const { bypass, tablas, sin_lectura } = rows[0]
    if (!bypass) throw new ErrorEntornoClub('el rol no salta RLS: pg_dump fallaría (¿migración #903 aplicada?)')
    if (sin_lectura.length > 0) throw new ErrorEntornoClub(`sin permiso de lectura en ${sin_lectura.join(', ')}`)
    return `${tablas} tablas · última migración ${version[0]?.name ?? '—'}`
  } catch (error) {
    if (error instanceof ErrorEntornoClub) throw error
    throw new ErrorEntornoClub(
      `No se puede leer la base de «${copia.club}»: ${(error as Error).message}` +
        '\n  ¿Está la base al día? (npm run migrate:club -- <club> --dry-run)',
    )
  } finally {
    await cliente.end().catch(() => {})
  }
}

ejecutar(async () => {
  const args = process.argv.slice(2)
  const subir = args.includes('--subir')
  if (args.some((a) => a !== '--subir')) throw new ErrorEntornoClub(USO)

  const { conCopia, sinCopia, errores } = leerClubesCopia()
  console.log('Clubes con copia de seguridad')
  for (const copia of conCopia) console.log(`  ${copia.club.padEnd(16)} ${copia.ref}`)
  if (conCopia.length === 0) console.log('  (ninguno)')
  if (sinCopia.length > 0) console.log(`Sin copia: ${sinCopia.join(', ')} (un club con datos reales debe tenerla)`)
  if (errores.length > 0) {
    throw new ErrorEntornoClub(
      `Corrige estos clubes antes de subir (el secreto debe llevarlos todos):\n  ${errores.map((e) => e.mensaje).join('\n  ')}`,
    )
  }
  if (conCopia.length === 0) {
    throw new ErrorEntornoClub(
      'Ningún .env.local.<club> define COPIA_DATABASE_URL, COPIA_S3_ACCESS_KEY_ID y COPIA_S3_SECRET_ACCESS_KEY (ver .env.club.example).',
    )
  }

  console.log('\nLo que se copiaría (leído con el rol copia_seguridad)')
  const fallos: string[] = []
  for (const copia of conCopia) {
    try {
      console.log(`  ✔ ${copia.club}: ${await resumirClub(copia)}`)
    } catch (error) {
      if (!(error instanceof ErrorEntornoClub)) throw error
      console.log(`  ✖ ${copia.club}: ${error.message}`)
      fallos.push(copia.club)
    }
  }
  if (fallos.length > 0) throw new ErrorEntornoClub(`Sin acceso a: ${fallos.join(', ')}. No se ha subido nada.`)

  if (!subir) {
    console.log(`\nTodo correcto. Para reescribir el secreto ${SECRETO}: npm run copias:clubes -- --subir`)
    return 0
  }

  const rl = createInterface({ input: stdin, output: stdout })
  try {
    console.log(
      `\nEl secreto ${SECRETO} de GitHub se sustituye entero por estos ${conCopia.length} clubes:` +
        ` ${conCopia.map((c) => c.club).join(', ')}.` +
        '\nUn club que ya tenía copia y no esté en la lista se quedará sin ella.',
    )
    if (!(await confirmar(rl, `¿Reescribir ${SECRETO}?`))) {
      console.log('Cancelado. Nada subido.')
      return 1
    }
    if ((await gh(['secret', 'set', SECRETO], secretoCopias(conCopia))) !== 0) {
      throw new ErrorEntornoClub(`gh no ha podido reescribir ${SECRETO}: el secreto sigue como estaba.`)
    }
    console.log(`✔ ${SECRETO} actualizado.`)

    if (!(await confirmar(rl, '¿Lanzar ahora «Copia de seguridad» para probarla (base y Storage)?'))) {
      console.log('Sin lanzar. La próxima copia será la programada de esta noche.')
      return 0
    }
    if ((await gh(['workflow', 'run', WORKFLOW, '-f', 'storage=true'])) !== 0) {
      throw new ErrorEntornoClub('gh no ha podido lanzar el workflow: lánzalo a mano (GitHub → Actions).')
    }
    console.log('✔ Workflow lanzado. Síguelo en GitHub → Actions («Copia de seguridad») y comprueba el fichero en B2.')
    return 0
  } finally {
    rl.close()
  }
})
