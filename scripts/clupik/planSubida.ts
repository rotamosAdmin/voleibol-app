/**
 * Qué páginas de Clupik subir (feature #1063, `npm run clupik:subir`): recorre
 * la carpeta local de la temporada, `<categoría>/<fase>/<grupo>/*.html`, y
 * comprueba cada grupo con las mismas reglas que la sincronización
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

function planGrupo(dirGrupo: string, carpeta: string, plan: PlanSubida): void {
  const ficheros = readdirSync(dirGrupo).filter((f) => /\.html?$/i.test(f) && statSync(path.join(dirGrupo, f)).isFile())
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

export function planificarSubida(dirTemporada: string): PlanSubida {
  const plan: PlanSubida = { grupos: [], problemas: [], vacias: [] }
  for (const categoria of subcarpetas(dirTemporada)) {
    if (!CARPETAS_CATEGORIA.has(categoria)) {
      plan.problemas.push(`«${categoria}» no es una categoría de ADS Sierra: usa una de ${[...CARPETAS_CATEGORIA].join(', ')}.`)
      continue
    }
    const dirCategoria = path.join(dirTemporada, categoria)
    for (const fase of subcarpetas(dirCategoria).filter((f) => nombreValido(f, categoria, plan.problemas))) {
      const dirFase = path.join(dirCategoria, fase)
      for (const grupo of subcarpetas(dirFase).filter((g) => nombreValido(g, `${categoria}/${fase}`, plan.problemas))) {
        planGrupo(path.join(dirFase, grupo), `${categoria}/${fase}/${grupo}`, plan)
      }
    }
  }
  return plan
}
