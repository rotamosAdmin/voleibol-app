import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #1038: los workflows guardan los secretos más valiosos (bases con
// `copia_seguridad`, claves de B2, CRON_SECRET, deploy key de la web pública).
// Este test lee `.github/workflows/*.yml` y falla si:
//   - una acción no está fijada por SHA completo con su versión en comentario
//     (una etiqueta se puede mover y correría código ajeno con los secretos);
//   - un job que ejecuta `npm ci` lleva un secreto en su `env` o en el propio
//     paso (lo vería cualquier script de instalación de cualquier dependencia);
//   - un job con secretos ejecuta `npm ci` sin `--ignore-scripts`;
//   - un checkout de otro repositorio deja las credenciales en `.git`.
// Ver docs/CI.md §«Cadena de suministro de GitHub Actions».

const DIR = join(process.cwd(), '.github', 'workflows')

interface Paso {
  texto: string
  nombre: string
}

interface Job {
  fichero: string
  nombre: string
  envDelJob: string
  pasos: Paso[]
}

/** Un secreto que no sea el `GITHUB_TOKEN` del propio run. */
const SECRETO = /secrets\.(?!GITHUB_TOKEN\b)\w+|secrets\[/

function jobsDe(fichero: string): Job[] {
  const lineas = readFileSync(join(DIR, fichero), 'utf8').split(/\r?\n/)
  const inicio = lineas.findIndex((l) => /^jobs:\s*$/.test(l))
  if (inicio === -1) return []

  const bloques: { nombre: string; lineas: string[] }[] = []
  for (const linea of lineas.slice(inicio + 1)) {
    const cabecera = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(linea)
    if (cabecera) bloques.push({ nombre: cabecera[1], lineas: [] })
    else bloques.at(-1)?.lineas.push(linea)
  }

  return bloques.map(({ nombre, lineas: l }) => {
    const idxPasos = l.findIndex((x) => /^ {4}steps:\s*$/.test(x))
    const cabeceraDelJob = idxPasos === -1 ? l : l.slice(0, idxPasos)
    const idxEnv = cabeceraDelJob.findIndex((x) => /^ {4}env:\s*$/.test(x))
    const envDelJob: string[] = []
    if (idxEnv !== -1) {
      for (const x of cabeceraDelJob.slice(idxEnv + 1)) {
        if (/^ {4}\S/.test(x)) break
        envDelJob.push(x)
      }
    }

    const pasos: Paso[] = []
    for (const x of idxPasos === -1 ? [] : l.slice(idxPasos + 1)) {
      if (/^ {6}- /.test(x)) {
        pasos.push({ texto: x, nombre: /name:\s*(.+)$/.exec(x)?.[1] ?? '' })
      } else if (pasos.length > 0) {
        pasos.at(-1)!.texto += `\n${x}`
        const nombre = /^ {8}name:\s*(.+)$/.exec(x)?.[1]
        if (nombre) pasos.at(-1)!.nombre = nombre
      }
    }
    return { fichero, nombre, envDelJob: envDelJob.join('\n'), pasos }
  })
}

const ficheros = readdirSync(DIR).filter((f) => f.endsWith('.yml'))
const jobs = ficheros.flatMap(jobsDe)

const usos = ficheros.flatMap((fichero) =>
  readFileSync(join(DIR, fichero), 'utf8')
    .split(/\r?\n/)
    .map((linea, i) => ({ fichero, linea: i + 1, texto: linea }))
    .filter(({ texto }) => /^\s*(- )?uses:/.test(texto))
    .filter(({ texto }) => !/uses:\s*\.\//.test(texto)),
)

const ejecutaNpmCi = (paso: Paso) => /\bnpm (ci|install)\b/.test(paso.texto)

describe('workflows: cadena de suministro (techdebt #1038)', () => {
  it('encuentra acciones y jobs que comprobar', () => {
    expect(usos.length).toBeGreaterThan(0)
    expect(jobs.length).toBeGreaterThan(0)
  })

  it.each(usos.map((u) => [`${u.fichero}:${u.linea}`, u] as const))(
    '%s fija la acción por SHA completo, con su versión en comentario',
    (_donde, uso) => {
      expect(uso.texto).toMatch(/uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+# v\d+(\.\d+){0,2}\s*$/)
    },
  )

  it.each(jobs.map((j) => [`${j.fichero} › ${j.nombre}`, j] as const))(
    '%s no pone secretos al alcance de npm ci',
    (_nombre, job) => {
      const pasosNpm = job.pasos.filter(ejecutaNpmCi)
      if (pasosNpm.length === 0) return

      expect(job.envDelJob, '`env` del job con un secreto: va solo en el paso que lo usa').not.toMatch(
        SECRETO,
      )
      for (const paso of pasosNpm) {
        expect(paso.texto, `el paso «${paso.nombre}» (npm ci) lleva un secreto`).not.toMatch(SECRETO)
      }

      const usaSecretos = job.pasos.some((p) => SECRETO.test(p.texto))
      if (usaSecretos) {
        for (const paso of pasosNpm) {
          expect(
            paso.texto,
            `el paso «${paso.nombre}»: un job con secretos instala con \`npm ci --ignore-scripts\``,
          ).toMatch(/npm ci --ignore-scripts/)
        }
      }
    },
  )

  it.each(jobs.map((j) => [`${j.fichero} › ${j.nombre}`, j] as const))(
    '%s no deja credenciales en el checkout de otro repositorio',
    (_nombre, job) => {
      for (const paso of job.pasos) {
        if (!/uses:\s*actions\/checkout@/.test(paso.texto)) continue
        if (!/^\s+repository:/m.test(paso.texto)) continue
        expect(paso.texto, `«${paso.nombre}»: falta \`persist-credentials: false\``).toMatch(
          /persist-credentials:\s*false/,
        )
        expect(paso.texto, `«${paso.nombre}»: la clave SSH se carga en el paso que la usa`).not.toMatch(
          /ssh-key:/,
        )
      }
    },
  )
})
