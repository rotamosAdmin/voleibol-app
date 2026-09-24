import type { PoolClient } from 'pg'

/**
 * Techdebt #411: comprobación de `es_admin()` centralizada — antes
 * reimplementada a mano (mismo `select es_admin() as es_admin` +
 * `if (!rows[0]?.es_admin)`) en cada punto de escritura/lectura admin-only,
 * 39 veces en 39 archivos. Misma conexión `pg`/mismo `client` que ya usa el
 * llamante (dentro de `conTransaccion`), sin pasar por PostgREST.
 *
 * Devuelve `true`/`false`; el llamante decide qué hacer si no es admin
 * (lanzar, devolver `false`, devolver un objeto de error propio...) — cada
 * call site conserva su contrato de retorno actual.
 */
export async function comprobarEsAdmin(client: PoolClient): Promise<boolean> {
  const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
  return !!rows[0]?.es_admin
}
