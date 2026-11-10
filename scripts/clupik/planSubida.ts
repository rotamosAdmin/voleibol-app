/**
 * Qué páginas de Clupik subir (feature #1063, `npm run clupik:subir`): recorre
 * la carpeta local de la temporada, `<categoría>[/<fase>[/<grupo>]]/*.html`
 * (una carpeta con páginas es una competición: con fases y grupos, con fases
 * sin grupos o, en una sola competición, la propia categoría), y comprueba
 * cada una con las mismas reglas que la sincronización
 * (`paginasValidasDeGrupo`) y los mismos lectores, para no subir nada que la
 * app vaya a rechazar. Sin red ni base de datos.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { CATEGORIAS_CLUPIK } from '@/lib/competiciones/proveedores/ClupikAdapter'
import { identificarFichero, paginasValidasDeGrupo, RE_CARPETA_CLUPIK, type PaginaLeida } from '@/lib/competiciones/proveedores/ClienteClupik'
import { leerCalendarioClupik, leerClasificacionClupik } from '@/lib/competiciones/proveedores/paginasClupik'

/** Un grupo listo para subir: su carpeta en el bucket (sin la temporada) y sus dos páginas. */
export type GrupoParaSubir = { carpeta: string; calendario: string; clasificacion: string; partidos: number; equipos: number }

export type PlanSubida = {
  grupos: GrupoParaSubir[]
  /** Lo que impide subir (nombres de carpeta, páginas que faltan o no valen). */
  problemas: string[]
  /** Carpetas de grupo sin páginas: se saltan. */
  vacias: string[]
}

const CARPETAS_CATEGORIA = new Set(CATEGORIAS_CLUPIK.map((c) => c.carpeta))

/** Subcarpetas de `ruta`, sin las `<página>_files` que crea «Guardar como → completa». */
function subcarpetas(ruta: string): string[] {
  return readdirSync(ruta, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.endsWith('_files'))
    .map((e) => e.name)
    .sort()
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function nombreValido(nombre: string, donde: string, problemas: string[]): boolean {
  if (RE_CARPETA_CLUPIK.test(nombre)) return true
  problemas.push(`«${donde}/${nombre}»: el nombre solo puede llevar minúsculas, números y guiones (p. ej. «1fase», «grupooro»).`)
  return false
}

function ficherosHtml(dir: string): string[] {
  return readdirSync(dir).filter((f) => /\.html?$/i.test(f) && statSync(path.join(dir, f)).isFile())
}

function planGrupo(dirGrupo: string, carpeta: string, plan: PlanSubida): void {
  const ficheros = ficherosHtml(dirGrupo)
  if (ficheros.length === 0) {
    plan.vacias.push(carpeta)
    return
  }
  try {
    const paginas: PaginaLeida[] = ficheros.map((nombre) => {
      const ruta = path.join(dirGrupo, nombre)
      return identificarFichero(carpeta, { nombre, actualizadoEn: statSync(ruta).mtime.toISOString() }, readFileSync(ruta, 'utf-8'))
    })
    const { calendario, clasificacion } = paginasValidasDeGrupo(carpeta, paginas)
    plan.grupos.push({
      carpeta,
      calendario: calendario.html,
      clasificacion: clasificacion.html,
      partidos: leerCalendarioClupik(calendario.html).length,
      equipos: leerClasificacionClupik(clasificacion.html).length,
    })
  } catch (error) {
    plan.problemas.push(mensaje(error))
  }
}

/** Los tres niveles posibles: categoría, fase y grupo. */
const NIVELES_MAXIMOS = 3

/**
 * Una carpeta de `<categoría>[/<fase>[/<grupo>]]`: con páginas es una
 * competición; si no, se baja a sus subcarpetas. Las dos cosas a la vez no
 * tienen sentido (¿es una sola competición o tiene fases?) y se señalan.
 */
function recorrer(dir: string, partes: string[], plan: PlanSubida): void {
  const carpeta = partes.join('/')
  const hijas = subcarpetas(dir).filter((h) => nombreValido(h, carpeta, plan.problemas))
  if (partes.length === NIVELES_MAXIMOS) {
    planGrupo(dir, carpeta, plan)
    if (hijas.length > 0) plan.problemas.push(`«${carpeta}»: no puede tener subcarpetas (${hijas.join(', ')}): solo hay tres niveles, categoría, fase y grupo.`)
    return
  }
  if (ficherosHtml(dir).length > 0) {
    if (hijas.length > 0) {
      plan.problemas.push(`«${carpeta}» tiene páginas y subcarpetas (${hijas.join(', ')}): o es una sola competición, o tiene fases y grupos, no las dos cosas.`)
    } else {
      planGrupo(dir, carpeta, plan)
    }
    return
  }
  for (const hija of hijas) recorrer(path.join(dir, hija), [...partes, hija], plan)
}

export function planificarSubida(dirTemporada: string): PlanSubida {
  const plan: PlanSubida = { grupos: [], problemas: [], vacias: [] }
  for (const categoria of subcarpetas(dirTemporada)) {
    if (!CARPETAS_CATEGORIA.has(categoria)) {
      plan.problemas.push(`«${categoria}» no es una categoría de ADS Sierra: usa una de ${[...CARPETAS_CATEGORIA].join(', ')}.`)
      continue
    }
    recorrer(path.join(dirTemporada, categoria), [categoria], plan)
  }
  return plan
}
