import { crearClienteSupabaseAdmin } from './supabaseAdmin'

// Bucket privado de las fotos de incidencias (techdebt #590): solo se
// accede con la service role, y `incidencias.foto_ruta` guarda la ruta del
// objeto dentro del bucket, nunca una URL.
export const BUCKET_FOTOS_INCIDENCIAS = 'incidencias'

// Corta a propósito: la URL solo sirve para pintar la foto en el modal que
// la ha pedido. El navegador la conserva en caché si se amplía después.
const SEGUNDOS_VALIDEZ_URL_FIRMADA = 5 * 60

/** URL firmada de corta duración, o null si Storage falla. */
export async function firmarUrlFotoIncidencia(ruta: string): Promise<string | null> {
  const { data, error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .createSignedUrl(ruta, SEGUNDOS_VALIDEZ_URL_FIRMADA)
  if (error || !data) return null
  return data.signedUrl
}

/** Contenido de la foto para adjuntarla a un email, o el motivo del fallo. */
export async function descargarFotoIncidencia(
  ruta: string
): Promise<{ ok: true; contenido: Buffer; tipo: string } | { ok: false; error: string }> {
  const { data, error } = await crearClienteSupabaseAdmin().storage.from(BUCKET_FOTOS_INCIDENCIAS).download(ruta)
  if (error || !data) return { ok: false, error: error?.message ?? 'sin contenido' }
  return { ok: true, contenido: Buffer.from(await data.arrayBuffer()), tipo: data.type }
}
