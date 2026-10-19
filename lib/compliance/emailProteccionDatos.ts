import type { PoolClient } from 'pg'
import { consultarTextoLegalVigente } from '@/lib/textosLegales'

export type ResultadoCambioEmailProteccionDatos = {
  /** `false` si el email ya era ese: no se toca nada. */
  cambiado: boolean
  /** Versión nueva de la política publicada, si la había y llevaba el email anterior. */
  versionPublicada: number | null
}

/**
 * Cambia `clubes.email_proteccion_datos` (feature #879) y, en la misma
 * transacción, publica una versión nueva de la política de privacidad: la
 * vigente con el email anterior sustituido por el nuevo. Hace falta porque
 * cada versión de `textos_legales` es inmutable y lleva los datos dentro
 * (#577), así que la política no lee `clubes` al pintarse. Una versión nueva
 * deja el acuse de todos pendiente otra vez (#578). Si el texto vigente no
 * contiene el email anterior (o no hay política), solo se cambia la columna:
 * no habría nada que corregir en lo publicado.
 *
 * Recibe el `client` para componerla con el permiso y los tests, que la
 * ejecutan en una transacción que se deshace (las versiones no se borran).
 */
export async function cambiarEmailProteccionDatos(
  client: PoolClient,
  emailNuevo: string,
): Promise<ResultadoCambioEmailProteccionDatos> {
  const { rows } = await client.query<{ email: string | null }>(
    `select email_proteccion_datos as email from clubes limit 1 for update`,
  )
  const emailAnterior = rows[0]?.email ?? null
  if (emailAnterior === emailNuevo) return { cambiado: false, versionPublicada: null }

  const { rowCount } = await client.query(`update clubes set email_proteccion_datos = $1`, [emailNuevo])
  if (rowCount !== 1) throw new Error('clubes: fila no actualizada')

  const vigente = emailAnterior ? await consultarTextoLegalVigente(client, 'privacidad') : null
  if (!emailAnterior || !vigente || !vigente.contenido.includes(emailAnterior)) {
    return { cambiado: true, versionPublicada: null }
  }

  const { rows: versiones } = await client.query<{ version: number }>(
    `insert into textos_legales (tipo, version, contenido)
     select 'privacidad', coalesce(max(version), 0) + 1, $1
       from textos_legales
      where club_id = club_unico_id() and tipo = 'privacidad'
     returning version`,
    [vigente.contenido.split(emailAnterior).join(emailNuevo)],
  )
  return { cambiado: true, versionPublicada: versiones[0].version }
}
