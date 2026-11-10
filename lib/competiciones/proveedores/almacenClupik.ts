import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

// Bucket privado de Storage con las páginas de Clupik que el admin guarda
// desde su navegador (Clupik bloquea a la app: análisis #564, feature #1063):
// `<temporada>/<categoría>[/<fase>[/<grupo>]]/<página>.html` (la carpeta con
// las páginas es la competición: con fases y grupos, con fases sin grupos o la
// propia categoría si es una sola). La app crea las carpetas de las
// categorías; el admin crea las de fases y grupos, si los hay, y sube cada
// semana el calendario y la clasificación de cada competición. Solo lo lee la app
// con la service role (sin políticas sobre `storage.objects`).

export const BUCKET_CLUPIK = 'clupik'
/** El fichero vacío con el que Supabase (y su panel) mantiene una carpeta sin nada dentro. */
export const MARCADOR_CARPETA = '.emptyFolderPlaceholder'
const LIMITE_LISTADO = 1000

export type FicheroAlmacen = { nombre: string; actualizadoEn: string | null }

/** Lo que el cliente de Clupik necesita de Storage; los tests lo sustituyen por uno en memoria. */
export type AlmacenPaginasClupik = {
  /** Subcarpetas directas de `ruta`. */
  carpetas(ruta: string): Promise<string[]>
  /** Ficheros `.html` directos de `ruta`. */
  ficherosHtml(ruta: string): Promise<FicheroAlmacen[]>
  leer(ruta: string): Promise<string>
  crearCarpeta(ruta: string): Promise<void>
}

const ERROR_ALMACEN = 'No se ha podido leer la carpeta de Clupik en Storage.'

export function almacenClupikEnStorage(): AlmacenPaginasClupik {
  const almacen = () => crearClienteSupabaseAdmin().storage.from(BUCKET_CLUPIK)
  async function listar(ruta: string) {
    const { data, error } = await almacen().list(ruta, { limit: LIMITE_LISTADO, sortBy: { column: 'name', order: 'asc' } })
    if (error || !data) throw new ErrorDeNegocio(ERROR_ALMACEN)
    return data
  }
  return {
    async carpetas(ruta) {
      // Una carpeta no tiene id en el listado de Storage; un fichero sí.
      return (await listar(ruta)).filter((e) => e.id === null).map((e) => e.name)
    },
    async ficherosHtml(ruta) {
      return (await listar(ruta))
        .filter((e) => e.id !== null && /\.html?$/i.test(e.name))
        .map((e) => ({ nombre: e.name, actualizadoEn: e.updated_at ?? null }))
    },
    async leer(ruta) {
      const { data, error } = await almacen().download(ruta)
      if (error || !data) throw new ErrorDeNegocio(ERROR_ALMACEN)
      return data.text()
    },
    async crearCarpeta(ruta) {
      const { error } = await almacen().upload(`${ruta}/${MARCADOR_CARPETA}`, new Blob([]), { upsert: true, contentType: 'text/plain' })
      if (error) throw new ErrorDeNegocio('No se ha podido crear la carpeta de Clupik en Storage.')
    },
  }
}
