import { createHash, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { crearClienteSupabaseAdmin } from './supabaseAdmin'
import { CONFIGURACION_IMAGEN, TAMANO_MAXIMO_REDUCIDA_KB, type TipoImagenClub } from './formatoImagenClub'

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
 * imagen que viajara en el archivo.
 */
export async function procesarImagenClub(
  archivo: Blob,
  tipo: TipoImagenClub
): Promise<{ ok: true; imagen: ImagenProcesada } | { ok: false; error: string }> {
  const etiqueta = CONFIGURACION_IMAGEN[tipo].etiqueta
  if (archivo.size === 0) return { ok: false, error: `${etiqueta}: el archivo está vacío.` }
  if (archivo.size > TAMANO_MAXIMO_REDUCIDA_KB * 1024) {
    return { ok: false, error: `${etiqueta}: el archivo supera el máximo de ${TAMANO_MAXIMO_REDUCIDA_KB} KB.` }
  }

  const entrada = Buffer.from(await archivo.arrayBuffer())
  let formato: string | undefined
  try {
    formato = (await sharp(entrada).metadata()).format
  } catch {
    formato = undefined
  }
  if (!formato || !FORMATOS_RECONOCIDOS.has(formato)) {
    return { ok: false, error: `${etiqueta}: el archivo no es una imagen PNG, JPG o WEBP válida.` }
  }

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
  return { ok: true, imagen }
}

/** Sube la imagen con un nombre nuevo (la URL cambia, así no hay caché vieja) y devuelve su URL pública. */
export async function subirImagenClub(imagen: ImagenProcesada, tipo: TipoImagenClub): Promise<string | null> {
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

/** Versión de la URL del favicon (app/api/club/icono): cambia con el escudo, así el navegador no se queda con el anterior. */
export function versionIconoClub(escudoUrl: string | null): string {
  return createHash('sha256').update(escudoUrl ?? '').digest('hex').slice(0, 10)
}
