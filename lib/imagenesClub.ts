import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { crearClienteSupabaseAdmin } from './supabaseAdmin'
import type { ImagenConfiguracion } from './configuracionPortable'
import { CONFIGURACION_IMAGEN, TAMANO_MAXIMO_REDUCIDA_KB, type TipoImagenAlmacenada, type TipoImagenClub } from './formatoImagenClub'

// Bucket público de las imágenes del club (feature #672): el escudo y la
// imagen del login se pintan también sin sesión. Solo sube y borra la app,
// con la service role (lib/supabaseAdmin.ts) — nunca el navegador.
export const BUCKET_IMAGENES_CLUB = 'club'

// Formatos que `sharp` debe reconocer en el contenido real del archivo: el
// `type` del File lo decide el cliente y no se usa para nada más que el
// aviso inmediato del formulario (#679).
const FORMATOS_RECONOCIDOS = new Set(['png', 'jpeg', 'webp'])

export type ImagenProcesada = { contenido: Buffer; tipo: 'image/png' | 'image/jpeg'; extension: 'png' | 'jpg' }

/**
 * Valida el contenido real de una imagen y la vuelve a codificar (sin
 * metadatos EXIF, con la orientación aplicada y como mucho del lado de su
 * tipo). Re-codificarla también descarta cualquier contenido ajeno a la
 * imagen que viajara en el archivo. `tamanoMaximoKB`: por defecto el del
 * formulario (cabe en el límite de 1 MB de las Server Actions); la
 * importación de configuración (issue #725) llega por una ruta y admite
 * más, porque una imagen exportada por la propia app puede pasar de 450 KB.
 */
export async function procesarImagenClub(
  archivo: Blob,
  tipo: TipoImagenAlmacenada,
  tamanoMaximoKB: number = TAMANO_MAXIMO_REDUCIDA_KB
): Promise<{ ok: true; imagen: ImagenProcesada } | { ok: false; error: string }> {
  const etiqueta = CONFIGURACION_IMAGEN[tipo].etiqueta
  if (archivo.size === 0) return { ok: false, error: `${etiqueta}: el archivo está vacío.` }
  if (archivo.size > tamanoMaximoKB * 1024) {
    return { ok: false, error: `${etiqueta}: el archivo supera el máximo de ${tamanoMaximoKB} KB.` }
  }

  const imagen = await recodificarImagenClub(Buffer.from(await archivo.arrayBuffer()), tipo)
  if (!imagen) return { ok: false, error: `${etiqueta}: el archivo no es una imagen PNG, JPG o WEBP válida.` }
  return { ok: true, imagen }
}

/**
 * Recodifica el contenido de una imagen del club al formato y tamaño de su
 * tipo, o `null` si `sharp` no lo reconoce como PNG, JPG o WEBP. Sin límite
 * de tamaño de entrada: también la usa la exportación de configuración
 * (feature #677) con las imágenes iniciales de `public/`, más grandes.
 */
export async function recodificarImagenClub(entrada: Buffer, tipo: TipoImagenAlmacenada): Promise<ImagenProcesada | null> {
  let formato: string | undefined
  try {
    formato = (await sharp(entrada).metadata()).format
  } catch {
    formato = undefined
  }
  if (!formato || !FORMATOS_RECONOCIDOS.has(formato)) return null

  const { ladoMaximo, formatoSalida } = CONFIGURACION_IMAGEN[tipo]
  const base = sharp(entrada)
    .rotate()
    .resize(ladoMaximo, ladoMaximo, { fit: 'inside', withoutEnlargement: true })
  const imagen: ImagenProcesada =
    formatoSalida === 'image/png'
      ? { contenido: await base.png({ compressionLevel: 9 }).toBuffer(), tipo: 'image/png', extension: 'png' }
      : {
          contenido: await base.flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer(),
          tipo: 'image/jpeg',
          extension: 'jpg',
        }
  return imagen
}

/** Sube la imagen con un nombre nuevo (la URL cambia, así no hay caché vieja) y devuelve su URL pública. */
export async function subirImagenClub(imagen: ImagenProcesada, tipo: TipoImagenAlmacenada): Promise<string | null> {
  const ruta = `${tipo}-${randomUUID()}.${imagen.extension}`
  const almacen = crearClienteSupabaseAdmin().storage.from(BUCKET_IMAGENES_CLUB)
  const { error } = await almacen.upload(ruta, imagen.contenido, { contentType: imagen.tipo, cacheControl: '31536000' })
  if (error) return null
  return almacen.getPublicUrl(ruta).data.publicUrl
}

/**
 * Ruta dentro del bucket de una URL guardada en `clubes`, o `null` si no
 * es del bucket (p. ej. los `/escudo.png` y `/login-hero.png` iniciales de
 * `public/`, que no se borran).
 */
export function rutaEnBucketClub(url: string | null): string | null {
  if (!url) return null
  const marca = `/storage/v1/object/public/${BUCKET_IMAGENES_CLUB}/`
  const posicion = url.indexOf(marca)
  return posicion === -1 ? null : decodeURIComponent(url.slice(posicion + marca.length))
}

/** Borra del bucket las imágenes de esas URLs que sean suyas. Un fallo no se propaga: queda un objeto huérfano, no un dato roto. */
export async function borrarImagenesClub(urls: (string | null)[]): Promise<void> {
  const rutas = urls.map(rutaEnBucketClub).filter((ruta): ruta is string => ruta !== null)
  if (rutas.length === 0) return
  await crearClienteSupabaseAdmin().storage.from(BUCKET_IMAGENES_CLUB).remove(rutas)
}

/**
 * Contenido de una imagen guardada en `clubes`: de `public/` (los valores
 * iniciales `/escudo.png`, `/login-hero.png`) o del bucket `club` — nunca de
 * una URL arbitraria. `null` si no es de ninguno de los dos o no se puede
 * leer. Lo usan el favicon (app/api/club/icono) y la exportación de
 * configuración (feature #677).
 */
export async function leerContenidoImagenClub(url: string): Promise<Buffer | null> {
  if (/^\/[\w.-]+$/.test(url)) {
    return readFile(path.join(process.cwd(), 'public', url)).catch(() => null)
  }
  const ruta = rutaEnBucketClub(url)
  if (!ruta) return null
  const { data } = await crearClienteSupabaseAdmin().storage.from(BUCKET_IMAGENES_CLUB).download(ruta)
  return data ? Buffer.from(await data.arrayBuffer()) : null
}

export const MOTIVO_IMAGEN_NO_INCLUIDA =
  'No se ha podido incluir en el fichero: cárgala por separado en Ajustes › Identidad de la otra instalación.'

/**
 * Imagen del club para "Exportar configuración" (feature #677): incrustada
 * como `data:` URI tras recodificarla con `sharp` igual que al subirla (sin
 * EXIF ni nada ajeno a la imagen, del lado máximo de su tipo), o el motivo
 * por el que no va. Nunca hace fallar la exportación.
 */
export async function imagenClubParaExportar(url: string | null, tipo: TipoImagenClub): Promise<ImagenConfiguracion> {
  if (!url) return null
  try {
    const contenido = await leerContenidoImagenClub(url)
    const imagen = contenido ? await recodificarImagenClub(contenido, tipo) : null
    if (!imagen) return { incluida: false, motivo: MOTIVO_IMAGEN_NO_INCLUIDA }
    return { incluida: true, tipo: imagen.tipo, datos: `data:${imagen.tipo};base64,${imagen.contenido.toString('base64')}` }
  } catch {
    return { incluida: false, motivo: MOTIVO_IMAGEN_NO_INCLUIDA }
  }
}

/** Versión de la URL del favicon (app/api/club/icono): cambia con el escudo, así el navegador no se queda con el anterior. */
export function versionIconoClub(escudoUrl: string | null): string {
  return createHash('sha256').update(escudoUrl ?? '').digest('hex').slice(0, 10)
}
