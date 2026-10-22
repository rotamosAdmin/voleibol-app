import type { PoolClient } from 'pg'
import type { PabellonExternoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { type BalonesAGuardar, type TipoBalonId } from '@/lib/pabellones/tiposBalon'

export type ResultadoPabellones = { ok: true } | { ok: false; error: string }
/** `enlace` (feature #751): temporada activa en la que completar los datos del club del proveedor, si faltan. */
export type ResultadoPabellonesExternos =
  | { ok: true; pabellones: PabellonExternoDTO[] }
  | { ok: false; error: string; enlace?: string }
export type { ProveedorFederacionOpcion } from '@/lib/pabellones/listadoPabellones'

export const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

export type CanchaNueva = { nombre: string; balones: BalonesAGuardar }
export type ClienteBd = PoolClient

/** Guarda la cantidad esperada de cada tipo: `null` borra la fila (sin configurar); no toca los tipos no enviados. */
export async function guardarBalones(client: ClienteBd, canchaId: string, balones: Array<[TipoBalonId, number | null]>) {
  for (const [tipo, cantidad] of balones) {
    if (cantidad === null) {
      await client.query('delete from canchas_balones where cancha_id = $1 and tipo_balon = $2', [canchaId, tipo])
    } else {
      await client.query(
        `insert into canchas_balones (cancha_id, tipo_balon, cantidad) values ($1, $2, $3)
         on conflict (cancha_id, tipo_balon) do update set cantidad = excluded.cantidad`,
        [canchaId, tipo, cantidad]
      )
    }
  }
}
