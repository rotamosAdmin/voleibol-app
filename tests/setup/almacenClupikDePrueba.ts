import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi } from 'vitest'
import { MARCADOR_CARPETA, type AlmacenPaginasClupik } from '@/lib/competiciones/proveedores/almacenClupik'

// Feature #1063: Storage de las páginas de Clupik, en memoria. Las páginas son
// copias guardadas desde el navegador (tests/fixtures/clupik/): Cadete
// Femenino 2025-26, 2ª Fase: GRUPO ORO (torneo 1323938, grupo 3675096).

export const fixtureClupik = (nombre: string) => readFileSync(join(process.cwd(), 'tests/fixtures/clupik', nombre), 'utf-8')

export const TEMPORADA_CLUPIK = 'temporada-2025-26'
export const GRUPO_ORO = 'cadete-femenino/2fase/grupooro'
/** COLLADO VILLALBA A, 7.º del GRUPO ORO. */
export const EQUIPO_COLLADO_A = '15686520'

type Fichero = { html: string; actualizadoEn: string }

/** Ficheros por ruta completa (`<temporada>/<categoría>/<fase>/<grupo>/<página>.html`); las carpetas salen de las rutas. */
export function almacenClupikDePrueba(ficheros: Record<string, string | Fichero> = {}) {
  const contenido = new Map<string, Fichero>(
    Object.entries(ficheros).map(([ruta, f]) => [ruta, typeof f === 'string' ? { html: f, actualizadoEn: '2026-03-01T10:00:00Z' } : f])
  )
  const almacen = {
    contenido,
    carpetas: vi.fn(async (ruta: string) => {
      const hijas = new Set<string>()
      for (const clave of contenido.keys()) {
        if (!clave.startsWith(`${ruta}/`)) continue
        const resto = clave.slice(ruta.length + 1).split('/')
        if (resto.length > 1) hijas.add(resto[0])
      }
      return [...hijas].sort()
    }),
    ficherosHtml: vi.fn(async (ruta: string) =>
      [...contenido]
        .filter(([clave]) => clave.startsWith(`${ruta}/`) && !clave.slice(ruta.length + 1).includes('/') && clave.endsWith('.html'))
        .map(([clave, f]) => ({ nombre: clave.slice(ruta.length + 1), actualizadoEn: f.actualizadoEn }))
    ),
    leer: vi.fn(async (ruta: string) => {
      const fichero = contenido.get(ruta)
      if (!fichero) throw new Error(`No existe ${ruta}`)
      return fichero.html
    }),
    crearCarpeta: vi.fn(async (ruta: string) => {
      contenido.set(`${ruta}/${MARCADOR_CARPETA}`, { html: '', actualizadoEn: '2026-03-01T10:00:00Z' })
    }),
  } satisfies AlmacenPaginasClupik & { contenido: Map<string, Fichero> }
  return almacen
}

/** El GRUPO ORO con su calendario de todas las jornadas y su clasificación, con los nombres con los que los guarda el navegador. */
export function paginasGrupoOro(carpeta = `${TEMPORADA_CLUPIK}/${GRUPO_ORO}`): Record<string, string> {
  return {
    [`${carpeta}/2ª Fase_ GRUPO ORO _ Calendario _ VOLEIBOL CADETE FEMENINO.html`]: fixtureClupik('calendario-oro.html'),
    [`${carpeta}/2ª Fase_ GRUPO ORO _ Clasificación _ VOLEIBOL CADETE FEMENINO.html`]: fixtureClupik('clasificacion-oro.html'),
  }
}
