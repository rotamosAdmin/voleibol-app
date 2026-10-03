import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS } from '@/lib/fotoIncidencia'

/** Filas tocadas por cada regla de compliance/09 (claves de `purgar_datos_vencidos()` + fotos). */
export type ResultadoPurga = Record<string, number>

/**
 * Purga de los plazos de conservación (feature #585,
 * compliance/09-politica-conservacion.md). Proceso sin usuario: camino de
 * sistema (feature #583). Las reglas sobre la base de datos van todas en
 * `purgar_datos_vencidos()` (una transacción); las fotos de incidencias
 * resueltas hace más de un año, aquí, porque viven en Storage.
 */
export async function purgarDatosVencidos(): Promise<ResultadoPurga> {
  const resultado = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ resultado: ResultadoPurga }>('select purgar_datos_vencidos() as resultado')
    return rows[0].resultado
  })
  return { ...resultado, fotos_incidencias: await purgarFotosIncidencias() }
}

/**
 * Primero Storage y después la base de datos: si Storage falla, la ruta se
 * queda y la siguiente purga lo vuelve a intentar (al revés quedaría un
 * archivo huérfano que ya nadie encontraría).
 */
async function purgarFotosIncidencias(): Promise<number> {
  const fotos = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; foto_ruta: string }>(
      `select id, foto_ruta from incidencias
        where foto_ruta is not null and resuelta_en < now() - interval '1 year'`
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
