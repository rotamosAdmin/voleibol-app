import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS } from '@/lib/fotoIncidencia'
import { rutasFotosCierreAnteriores } from '@/lib/pabellones/fotosCierre'

/** Filas tocadas por cada regla de compliance/09 (claves de `purgar_datos_vencidos()` + fotos). */
export type ResultadoPurga = Record<string, number>

/** Rutas por llamada a `remove()` de Storage. */
const RUTAS_POR_BORRADO = 1000

/**
 * Purga de los plazos de conservación (feature #585,
 * compliance/09-politica-conservacion.md). Proceso sin usuario: camino de
 * sistema (feature #583). Las reglas sobre la base de datos van todas en
 * `purgar_datos_vencidos()` (una transacción); las fotos, aquí, porque viven
 * en Storage: las de incidencias resueltas hace más de un año y las de la
 * checklist de cierre subidas hace más de un mes.
 */
export async function purgarDatosVencidos(): Promise<ResultadoPurga> {
  const resultado = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ resultado: ResultadoPurga }>('select purgar_datos_vencidos() as resultado')
    return rows[0].resultado
  })
  return {
    ...resultado,
    visitas_web_publica: await purgarVisitasWebPublica(),
    fotos_incidencias: await purgarFotosIncidencias(),
    fotos_cierre: await purgarFotosCierre(),
  }
}

/** Recuentos de visitas de la web pública de más de 12 meses (feature #774). */
async function purgarVisitasWebPublica(): Promise<number> {
  const { rowCount } = await conTransaccionSistema((client) =>
    client.query(
      `delete from visitas_web_publica
        where dia < (now() at time zone zona_horaria_club())::date - interval '12 months'`
    )
  )
  return rowCount ?? 0
}

/**
 * Primero Storage y después la base de datos: si Storage falla, la ruta se
 * queda y la siguiente purga lo vuelve a intentar (al revés quedaría un
 * archivo huérfano que ya nadie encontraría).
 */
async function purgarFotosIncidencias(): Promise<number> {
  const fotos = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; foto_ruta: string }>(
      `select i.id, i.foto_ruta
         from incidencias i
         join operaciones o on o.id = i.operacion_id
        where i.foto_ruta is not null and o.resuelta_en < now() - interval '1 year'`
    )
    return rows
  })
  if (fotos.length === 0) return 0

  const { error } = await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_FOTOS_INCIDENCIAS)
    .remove(fotos.map((f) => f.foto_ruta))
  if (error) throw new Error('No se han podido borrar las fotos de incidencias: ' + error.message)

  await conTransaccionSistema((client) =>
    client.query('update incidencias set foto_ruta = null where id = any($1::uuid[])', [fotos.map((f) => f.id)])
  )
  return fotos.length
}

/**
 * Fotos de la checklist de cierre subidas hace más de un mes: las guardadas
 * en un cierre y las que se quedaron solo en Storage. Mismo orden que las de
 * incidencias; las rutas de la base de datos se buscan también para quitar
 * las que ya se borraron de Storage en una purga que falló a medias.
 */
async function purgarFotosCierre(): Promise<number> {
  const { limite, guardadas } = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ limite_ms: string; rutas: string[] }>(
      `select (extract(epoch from now() - interval '1 month') * 1000)::bigint as limite_ms,
              array(select foto_ruta from cierres_pabellon_items where foto_en < now() - interval '1 month') as rutas`
    )
    return { limite: new Date(Number(rows[0].limite_ms)), guardadas: rows[0].rutas }
  })
  const rutas = [...new Set([...guardadas, ...(await rutasFotosCierreAnteriores(limite))])]
  if (rutas.length === 0) return 0

  const bucket = crearClienteSupabaseAdmin().storage.from(BUCKET_FOTOS_INCIDENCIAS)
  for (let inicio = 0; inicio < rutas.length; inicio += RUTAS_POR_BORRADO) {
    const { error } = await bucket.remove(rutas.slice(inicio, inicio + RUTAS_POR_BORRADO))
    if (error) throw new Error('No se han podido borrar las fotos de cierre: ' + error.message)
  }

  await conTransaccionSistema((client) =>
    client.query('update cierres_pabellon_items set foto_ruta = null, foto_en = null where foto_ruta = any($1::text[])', [rutas])
  )
  return rutas.length
}
