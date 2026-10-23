import type { PoolClient } from 'pg'

export type DatosIncidencia = {
  tipo: string
  descripcion: string | null
  reportadoPor: string
  sesionId?: string | null
  partidoId?: string | null
  pabellonId?: string | null
  canchaId?: string | null
  fotoRuta?: string | null
  fotoError?: string | null
}

/**
 * Da de alta una incidencia con `crear_incidencia()`: su operación (estado,
 * descripción, ubicación y quién la reporta) y el detalle en `incidencias`,
 * con el mismo id. Corre con el RLS de quien la reporta (docs/DATABASE.md
 * §«Operaciones e incidencias»).
 */
export async function altaIncidencia(client: PoolClient, datos: DatosIncidencia): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `select crear_incidencia($1, $2, $3,
       p_sesion_id => $4, p_partido_id => $5, p_pabellon_id => $6, p_cancha_id => $7,
       p_foto_ruta => $8, p_foto_error => $9) as id`,
    [
      datos.tipo,
      datos.descripcion,
      datos.reportadoPor,
      datos.sesionId ?? null,
      datos.partidoId ?? null,
      datos.pabellonId ?? null,
      datos.canchaId ?? null,
      datos.fotoRuta ?? null,
      datos.fotoError ?? null,
    ]
  )
  return rows[0].id
}
