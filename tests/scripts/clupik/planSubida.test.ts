import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { planificarSubida } from '../../../scripts/clupik/planSubida'
import { fixtureClupik } from '../../setup/almacenClupikDePrueba'

// Feature #1063: `npm run clupik:subir` comprueba la carpeta local antes de
// subir nada, con las mismas reglas que la sincronización.

const CALENDARIO = fixtureClupik('calendario-oro.html')
const CLASIFICACION = fixtureClupik('clasificacion-oro.html')

let dir: string
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function carpetaTemporada(ficheros: Record<string, string>): string {
  dir = mkdtempSync(path.join(tmpdir(), 'clupik-'))
  for (const [ruta, contenido] of Object.entries(ficheros)) {
    mkdirSync(path.dirname(path.join(dir, ruta)), { recursive: true })
    writeFileSync(path.join(dir, ruta), contenido)
  }
  return dir
}

describe('planificarSubida', () => {
  it('un grupo con su calendario y su clasificación, con el nombre que les dé el navegador', () => {
    const plan = planificarSubida(
      carpetaTemporada({
        'cadete-femenino/2fase/grupooro/2ª Fase_ GRUPO ORO _ Calendario.html': CALENDARIO,
        'cadete-femenino/2fase/grupooro/2ª Fase_ GRUPO ORO _ Clasificación.html': CLASIFICACION,
        'cadete-femenino/2fase/grupooro/2ª Fase_ GRUPO ORO _ Calendario_files/analytics.js': '',
        'cadete-femenino/2fase/grupoplata/.gitkeep': '',
      })
    )

    expect(plan.problemas).toEqual([])
    expect(plan.grupos).toEqual([expect.objectContaining({ carpeta: 'cadete-femenino/2fase/grupooro', partidos: 45, equipos: 10 })])
    expect(plan.grupos[0].calendario).toBe(CALENDARIO)
    expect(plan.vacias).toEqual(['cadete-femenino/2fase/grupoplata'])
  })

  it('con dos calendarios, sube el guardado más tarde', () => {
    const viejo = CALENDARIO.replace('ALPEDRETE A', 'ALPEDRETE VIEJO')
    const ruta = carpetaTemporada({
      'cadete-femenino/2fase/grupooro/calendario-viejo.html': viejo,
      'cadete-femenino/2fase/grupooro/calendario.html': CALENDARIO,
      'cadete-femenino/2fase/grupooro/clasificacion.html': CLASIFICACION,
    })
    utimesSync(path.join(ruta, 'cadete-femenino/2fase/grupooro/calendario-viejo.html'), new Date('2026-01-01'), new Date('2026-01-01'))

    expect(planificarSubida(ruta).grupos[0].calendario).toBe(CALENDARIO)
  })

  it('señala categorías y carpetas mal nombradas y grupos incompletos, sin dar nada por bueno', () => {
    const plan = planificarSubida(
      carpetaTemporada({
        'infantilFem/1fase/grupo2/calendario.html': CALENDARIO,
        'cadete-femenino/1 fase/grupo1/calendario.html': CALENDARIO,
        'cadete-femenino/2fase/grupooro/calendario.html': CALENDARIO,
      })
    )

    expect(plan.grupos).toEqual([])
    expect(plan.problemas).toEqual([
      expect.stringContaining('«cadete-femenino/1 fase»: el nombre solo puede llevar minúsculas'),
      expect.stringContaining('Falta la página de Clasificación en la carpeta «cadete-femenino/2fase/grupooro»'),
      expect.stringContaining('«infantilFem» no es una categoría de ADS Sierra'),
    ])
  })
})
