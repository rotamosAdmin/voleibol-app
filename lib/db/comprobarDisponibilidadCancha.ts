import type { PoolClient } from 'pg'

/**
 * Issue #260: primera comprobación "dura" (bloqueante) de horario de la app
 * — el resto de solapamientos (#164, colisión de cancha en el cuadrante...)
 * solo avisan, nunca impiden guardar. La disponibilidad real de una cancha
 * combina los dos niveles independientes de la issue #258: pabellon.disponible
 * AND cancha.disponible (el cierre de un pabellón no se propaga a sus
 * canchas, ver docs/DATABASE.md).
 *
 * Devuelve el mensaje de error si la cancha no está disponible (o no
 * existe), o null si se puede planificar sobre ella.
 */
export async function errorCanchaNoDisponible(client: PoolClient, canchaId: string): Promise<string | null> {
  const { rows } = await client.query<{
    cancha_nombre: string
    cancha_disponible: boolean
    pabellon_nombre: string
    pabellon_disponible: boolean
  }>(
    `select c.nombre as cancha_nombre, c.disponible as cancha_disponible,
            p.nombre as pabellon_nombre, p.disponible as pabellon_disponible
       from canchas c
       join pabellones p on p.id = c.pabellon_id
      where c.id = $1`,
    [canchaId]
  )

  const fila = rows[0]
  if (!fila) return 'La cancha seleccionada no existe.'
  if (!fila.pabellon_disponible) {
    return `El pabellón "${fila.pabellon_nombre}" no está disponible (cerrado) — no se puede planificar en él.`
  }
  if (!fila.cancha_disponible) {
    return `La cancha "${fila.cancha_nombre}" no está disponible (cerrada) — no se puede planificar en ella.`
  }
  return null
}
