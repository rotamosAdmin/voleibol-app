import type { PoolClient } from 'pg'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { normalizarEscudo } from './normalizarEscudo'
import { createHash } from 'node:crypto'
import { esProveedorLiga, obtenerEscudoDelProveedor, proveedorConEscudos } from './proveedores/construirAdaptador'

// Techdebt #738: los escudos de las federaciones se descargan una sola vez
// por club y se sirven desde el bucket público `escudos` (mismo motivo que
// `club`, #672: no son datos personales y se pintan también sin sesión).
// Solo sube la app, con la service role (lib/supabaseAdmin.ts).
export const BUCKET_ESCUDOS = 'escudos'

/** Plazo para volver a pedir a la federación un club del que no devolvió escudo (decisión de la usuaria en #738). */
export const DIAS_REINTENTO_SIN_ESCUDO = 7

type EjecutorTransaccion = <T>(fn: (client: PoolClient) => Promise<T>) => Promise<T>

type FilaEscudo = { club_id_externo: string; url: string | null; pendiente: boolean }

/** Los ids de club de las federaciones son numéricos; esto basta para que la ruta del bucket sea segura. */
const ID_CLUB_VALIDO = /^[\w-]{1,40}$/

/** Ruta del escudo dentro del bucket `escudos`. */
export function rutaEscudoGuardado(proveedorCode: string, clubIdExterno: string, version?: string): string {
  return `${proveedorCode}/${clubIdExterno}${version ? `-${version}` : ''}.png`
}

function consultarEscudos(client: PoolClient, proveedorCode: string, clubIds: string[]) {
  // `pendiente`: sin escudo y ya pasado el plazo de reintento.
  return client.query<FilaEscudo>(
    `select club_id_externo, url,
            url is null and intentado_en < now() - make_interval(days => $3) as pendiente
       from escudos_clubes
      where proveedor_code = $1 and club_id_externo = any($2::text[])`,
    [proveedorCode, clubIds, DIAS_REINTENTO_SIN_ESCUDO]
  )
}

/**
 * ¿Aparece este club en alguna competición de ese proveedor (partidos propios,
 * partidos de la competición o clasificación)? Techdebt #1039: la carga
 * perezosa solo pide a la federación, y solo guarda una fila en
 * `escudos_clubes`, de un club que la sincronización ya ha traído; si no,
 * cualquier cuenta podría inventar ids sin fin. Se comprueba con los permisos
 * de quien pide el escudo: ve el escudo porque ve el partido o la fila de
 * clasificación en la que sale.
 */
async function clubConocidoDelProveedor(client: PoolClient, proveedorCode: string, clubIdExterno: string): Promise<boolean> {
  const { rows } = await client.query<{ conocido: boolean }>(
    `select exists (
       select 1
         from competiciones c
         join proveedores_competicion pc on pc.id = c.proveedor_id
        where pc.code = $1
          and (exists (select 1 from clasificaciones cf where cf.competicion_id = c.id and cf.club_id_externo = $2)
            or exists (select 1 from partidos p where p.competicion_id = c.id and $2 in (p.club_id_externo, p.rival_club_id_externo))
            or exists (select 1 from partidos_competicion pp
                        where pp.competicion_id = c.id and $2 in (pp.local_club_id_externo, pp.visitante_club_id_externo)))
     ) as conocido`,
    [proveedorCode, clubIdExterno]
  )
  return rows[0].conocido
}

/**
 * Descarga el escudo de la federación, lo normaliza, lo sube al bucket y
 * registra el intento. Devuelve la URL pública o `null` si la federación no
 * tiene escudo. Un fallo de red o de Storage no se registra (lanza): se
 * volverá a intentar en la próxima petición, no dentro de una semana.
 *
 * Concurrencia: dos descargas simultáneas del mismo club suben el mismo
 * fichero (`upsert`) y la fila se resuelve con `on conflict`; una URL ya
 * guardada nunca se pisa con un `null`.
 */
async function descargarYGuardar(
  enTransaccion: EjecutorTransaccion,
  proveedorCode: string,
  clubIdExterno: string
): Promise<string | null> {
  const escudo = await obtenerEscudoDelProveedor(proveedorCode, clubIdExterno)

  let url: string | null = null
  if (escudo) {
    // Una respuesta que no es una imagen cuenta como "sin escudo".
    const png = await normalizarEscudo(escudo.cuerpo).catch(() => null)
    if (png) {
      const almacen = crearClienteSupabaseAdmin().storage.from(BUCKET_ESCUDOS)
      // Feature #851: el escudo de una liga se edita; la versión (huella del contenido) cambia la URL y evita servir el anterior desde caché.
      const version = esProveedorLiga(proveedorCode) ? createHash('sha1').update(png).digest('hex').slice(0, 10) : undefined
      const ruta = rutaEscudoGuardado(proveedorCode, clubIdExterno, version)
      const { error } = await almacen.upload(ruta, png, { contentType: 'image/png', cacheControl: '31536000', upsert: true })
      if (error) throw new Error(`No se ha podido guardar el escudo: ${error.message}`)
      url = almacen.getPublicUrl(ruta).data.publicUrl
    }
  }

  return enTransaccion(async (client) => {
    const { rows } = await client.query<{ url: string | null }>(
      `insert into escudos_clubes (proveedor_code, club_id_externo, url, descargado_en, intentado_en)
       values ($1, $2, $3, case when $3::text is null then null else now() end, now())
       on conflict (proveedor_code, club_id_externo) do update
         set url = case when $4 then coalesce(excluded.url, escudos_clubes.url) else coalesce(escudos_clubes.url, excluded.url) end,
             descargado_en = case when $4 then coalesce(excluded.descargado_en, escudos_clubes.descargado_en)
                                  else coalesce(escudos_clubes.descargado_en, excluded.descargado_en) end,
             intentado_en = excluded.intentado_en
       returning url`,
      [proveedorCode, clubIdExterno, url, esProveedorLiga(proveedorCode)]
    )
    return rows[0].url
  })
}

/**
 * URL pública del escudo guardado de un club, o `null` si la federación no
 * lo tiene. Carga perezosa: si no está guardado, lo descarga en ese momento
 * (una sola vez); un club sin escudo solo se reintenta pasado
 * `DIAS_REINTENTO_SIN_ESCUDO`; un id que no sale en ninguna competición del
 * proveedor se descarta sin pedirlo ni guardarlo (techdebt #1039). Usado por `/api/escudos/[proveedor]/[clubIdExterno]`.
 */
export async function urlEscudoGuardado(
  enTransaccion: EjecutorTransaccion,
  proveedorCode: string,
  clubIdExterno: string
): Promise<string | null> {
  if (!proveedorConEscudos(proveedorCode) || !ID_CLUB_VALIDO.test(clubIdExterno)) return null

  const { rows } = await enTransaccion((client) => consultarEscudos(client, proveedorCode, [clubIdExterno]))
  const fila = rows[0]
  if (fila?.url) return fila.url
  if (fila && !fila.pendiente) return null
  if (!(await enTransaccion((client) => clubConocidoDelProveedor(client, proveedorCode, clubIdExterno)))) return null
  return descargarYGuardar(enTransaccion, proveedorCode, clubIdExterno)
}

/**
 * Descarga los escudos de los clubes que aún no están guardados (o sin
 * escudo y con el plazo de reintento cumplido). Lo llama cada
 * sincronización de competición (`CompetitionService`). Nunca lanza: un
 * escudo que falla se queda para la carga perezosa.
 */
export async function guardarEscudosQueFaltan(
  enTransaccion: EjecutorTransaccion,
  proveedorCode: string,
  clubIds: (string | null)[]
): Promise<void> {
  if (!proveedorConEscudos(proveedorCode)) return
  const unicos = [...new Set(clubIds.filter((id): id is string => !!id && ID_CLUB_VALIDO.test(id)))]
  if (unicos.length === 0) return

  const { rows } = await enTransaccion((client) => consultarEscudos(client, proveedorCode, unicos))
  // El escudo de una liga puede haber cambiado desde la última sincronización: se revisa siempre (feature #851).
  const resueltos = new Set(esProveedorLiga(proveedorCode) ? [] : rows.filter((f) => f.url || !f.pendiente).map((f) => f.club_id_externo))

  for (const clubIdExterno of unicos) {
    if (resueltos.has(clubIdExterno)) continue
    try {
      await descargarYGuardar(enTransaccion, proveedorCode, clubIdExterno)
    } catch (error) {
      console.warn(`Escudo ${proveedorCode}/${clubIdExterno} no disponible: ${(error as Error).message}`)
    }
  }
}
