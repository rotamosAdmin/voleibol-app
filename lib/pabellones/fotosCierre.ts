import { randomUUID } from 'node:crypto'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS } from '@/lib/fotoIncidencia'
import { procesarFotoIncidencia } from '@/lib/fotoIncidenciaSubida'
import { PREFIJO_FOTOS_CIERRE, horaSubidaDeRutaFotoCierre, rutaFotoCierre } from './checklist'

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
  // Techdebt #906: se sube la foto recodificada (JPEG sin EXIF), no el archivo recibido.
  const procesada = await procesarFotoIncidencia(foto)
  if (!procesada.ok) return procesada

  const subidaEn = new Date()
  const ruta = rutaFotoCierre(pabellonId, fecha, subidaEn.getTime(), randomUUID(), procesada.foto.extension)
  const { error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .upload(ruta, procesada.foto.contenido, { contentType: procesada.foto.tipo })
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

const OBJETOS_POR_PAGINA = 1000

/**
 * Rutas de las fotos de cierre subidas antes de `limite`, recorriendo Storage
 * (`cierres/<pabellón>/<fecha>/`): incluye las que no llegaron a ningún
 * cierre (checklist sin completar, foto cambiada por otra), que no están en
 * la base de datos.
 */
export async function rutasFotosCierreAnteriores(limite: Date): Promise<string[]> {
  const bucket = crearClienteSupabaseAdmin().storage.from(BUCKET_FOTOS_INCIDENCIAS)
  const nombresEn = async (prefijo: string): Promise<string[]> => {
    const nombres: string[] = []
    for (let offset = 0; ; offset += OBJETOS_POR_PAGINA) {
      const { data, error } = await bucket.list(prefijo, { limit: OBJETOS_POR_PAGINA, offset })
      if (error) throw new Error('No se han podido listar las fotos de cierre: ' + error.message)
      nombres.push(...data.map((objeto) => objeto.name))
      if (data.length < OBJETOS_POR_PAGINA) return nombres
    }
  }

  // La foto se sube el día del cierre o después: un día posterior al límite
  // (con un día de margen por la zona del club) no tiene ninguna anterior.
  const ultimoDia = new Date(limite.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const rutas: string[] = []
  for (const pabellonId of await nombresEn(PREFIJO_FOTOS_CIERRE)) {
    for (const fecha of await nombresEn(`${PREFIJO_FOTOS_CIERRE}/${pabellonId}`)) {
      if (fecha > ultimoDia) continue
      for (const nombre of await nombresEn(`${PREFIJO_FOTOS_CIERRE}/${pabellonId}/${fecha}`)) {
        const ruta = `${PREFIJO_FOTOS_CIERRE}/${pabellonId}/${fecha}/${nombre}`
        const subidaEn = horaSubidaDeRutaFotoCierre(ruta, pabellonId, fecha)
        if (subidaEn && subidaEn < limite) rutas.push(ruta)
      }
    }
  }
  return rutas
}

/** URL firmada de corta duración para ver la foto, o null si Storage falla. */
export async function firmarUrlFotoCierre(ruta: string): Promise<string | null> {
  const { data, error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .createSignedUrl(ruta, SEGUNDOS_VALIDEZ_URL_FIRMADA)
  return error || !data ? null : data.signedUrl
}
