import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { leerContenidoImagenClub } from '@/lib/imagenesClub'
import { esUuid } from '@/lib/validacion'

/**
 * Escudo del club de un participante de liga, para guardarlo como los de las
 * federaciones (`lib/competiciones/escudosGuardados.ts`). El escudo es del
 * club (feature #851): el de `liga_clubes` en un equipo externo y el de
 * Ajustes › Identidad (`clubes.escudo_url`) en uno propio. `null` si el club
 * no tiene escudo o la imagen no se puede leer.
 */
const SELECT_ESCUDO_PARTICIPANTE = `select pa.id, case when pa.equipo_id is not null then c.escudo_url else lc.escudo_url end as escudo_url
         from liga_participantes pa
         join liga_clubes lc on lc.id = pa.liga_club_id
         left join clubes c on c.id = pa.club_id`

/** URL del escudo de cada participante de una edición (`null` sin escudo), por id de participante (feature #966). */
export async function escudosDeParticipantesLiga(client: PoolClient, edicionId: string): Promise<Map<string, string | null>> {
  const { rows } = await client.query<{ id: string; escudo_url: string | null }>(`${SELECT_ESCUDO_PARTICIPANTE} where pa.edicion_id = $1`, [edicionId])
  return new Map(rows.map((f) => [f.id, f.escudo_url]))
}

export async function obtenerEscudoParticipanteLiga(participanteId: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  if (!esUuid(participanteId)) return null
  const url = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ escudo_url: string | null }>(`${SELECT_ESCUDO_PARTICIPANTE} where pa.id = $1`, [participanteId])
    return rows[0]?.escudo_url ?? null
  })
  if (!url) return null
  const contenido = await leerContenidoImagenClub(url)
  if (!contenido) return null
  const cuerpo = new Uint8Array(contenido).buffer
  return { cuerpo, contentType: 'image/png' }
}
