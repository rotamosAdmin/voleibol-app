import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #973: sin `timeout-minutes`, GitHub deja correr un job colgado
// hasta 6 horas y ese tiempo se cobra. Este test lee `.github/workflows/*.yml`
// y falla si algún job no lleva el límite, o lo lleva por encima de 60 minutos
// sin una línea de comentario que lo justifique. Ver docs/CI.md §«Límite de
// tiempo de los jobs».

const DIR = join(process.cwd(), '.github', 'workflows')
const LIMITE_SIN_JUSTIFICAR = 60

interface Job {
  fichero: string
  nombre: string
  minutos: number | null
  justificado: boolean
}

function jobsDe(fichero: string): Job[] {
  const lineas = readFileSync(join(DIR, fichero), 'utf8').split(/\r?\n/)
  const inicio = lineas.findIndex((l) => /^jobs:\s*$/.test(l))
  if (inicio === -1) return []

  const jobs: Job[] = []
  let actual: Job | null = null
  for (const linea of lineas.slice(inicio + 1)) {
    const cabecera = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(linea)
    if (cabecera) {
      actual = { fichero, nombre: cabecera[1], minutos: null, justificado: false }
      jobs.push(actual)
      continue
    }
    if (!actual) continue
    const limite = /^ {4}timeout-minutes:\s*(\d+)\s*(#.*)?$/.exec(linea)
    if (limite) {
      actual.minutos = Number(limite[1])
      actual.justificado = Boolean(limite[2])
    }
  }
  return jobs
}

const jobs = readdirSync(DIR)
  .filter((f) => f.endsWith('.yml'))
  .flatMap(jobsDe)

describe('workflows con timeout-minutes (techdebt #973)', () => {
  it('encuentra jobs que comprobar', () => {
    expect(jobs.length).toBeGreaterThan(0)
  })

  it.each(jobs.map((j) => [`${j.fichero} › ${j.nombre}`, j] as const))(
    '%s lleva timeout-minutes',
    (_nombre, job) => {
      expect(job.minutos, 'falta `timeout-minutes` en el job').not.toBeNull()
      if (job.minutos! > LIMITE_SIN_JUSTIFICAR) {
        expect(
          job.justificado,
          `supera ${LIMITE_SIN_JUSTIFICAR} min: justifícalo con un comentario en la misma línea`,
        ).toBe(true)
      }
    },
  )
})
