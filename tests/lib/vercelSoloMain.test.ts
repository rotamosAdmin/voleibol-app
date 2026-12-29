import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #1118: los proyectos de Vercel (uno por club) despliegan solo
// `main`. Se fija en `vercel.json`, común a todos, y no solo en el panel de
// cada proyecto. Ver docs/WORKFLOW.md §«Publicar una versión».

const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8'))

describe('vercel.json despliega solo main', () => {
  // Vercel despliega si alguna de las reglas que casan con la rama es `true`:
  // `**` apaga todas (también las que llevan `/`) y `main` vuelve a encenderse.
  it('desactiva el despliegue de todas las ramas salvo main', () => {
    expect(config.git?.deploymentEnabled).toEqual({ '**': false, main: true })
  })
})
