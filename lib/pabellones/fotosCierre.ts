import { randomUUID } from 'node:crypto'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS } from '@/lib/fotoIncidencia'
import { extensionFotoIncidencia, motivoFotoNoValida } from '@/lib/formatoFotoIncidencia'
import { rutaFotoCierre } from './checklist'

// Feature #450: fotos de la checklist de cierre. Mismo bucket privado que las
// fotos de incidencias (se accede solo con la service role y se guarda la
// ruta, nunca una URL), bajo el prefijo `cierres/`. La hora de la foto es la
// del servidor al subirla y viaja dentro de la ruta.

const SEGUNDOS_VALIDEZ_URL_FIRMADA = 5 * 60

export async function subirFotoCierre(
  pabellonId: string,
  fecha: string,
  foto: File
): Promise<{ ok: true; ruta: string; subidaEn: Date } | { ok: false; error: string }> {
  const motivo = motivoFotoNoValida(foto)
  if (motivo) return { ok: false, error: motivo }

  const subidaEn = new Date()
  const ruta = rutaFotoCierre(pabellonId, fecha, subidaEn.getTime(), randomUUID(), extensionFotoIncidencia(foto.type))
  const { error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .upload(ruta, foto, { contentType: foto.type })
  if (error) return { ok: false, error: 'No se ha podido subir la foto: ' + error.message }
  return { ok: true, ruta, subidaEn }
}

/** ¿Existe de verdad el objeto? La ruta llega del navegador. */
export async function existeFotoCierre(ruta: string): Promise<boolean> {
  const separador = ruta.lastIndexOf('/')
  const { data, error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .list(ruta.slice(0, separador), { search: ruta.slice(separador + 1), limit: 1 })
  return !error && !!data?.some((objeto) => objeto.name === ruta.slice(separador + 1))
}

export async function borrarFotosCierre(rutas: string[]): Promise<void> {
  if (rutas.length === 0) return
  await crearClienteSupabaseAdmin().storage.from(BUCKET_FOTOS_INCIDENCIAS).remove(rutas).catch(() => {})
}

/** URL firmada de corta duración para ver la foto, o null si Storage falla. */
export async function firmarUrlFotoCierre(ruta: string): Promise<string | null> {
  const { data, error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .createSignedUrl(ruta, SEGUNDOS_VALIDEZ_URL_FIRMADA)
  return error || !data ? null : data.signedUrl
}
