import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { leerContenidoImagenClub } from '@/lib/imagenesClub'

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Escudo del club de un participante de liga, para guardarlo como los de las
 * federaciones (`lib/competiciones/escudosGuardados.ts`). El escudo es del
 * club (feature #851): el de `liga_clubes` en un equipo externo y el de
 * Ajustes › Identidad (`clubes.escudo_url`) en uno propio. `null` si el club
 * no tiene escudo o la imagen no se puede leer.
 */
export async function obtenerEscudoParticipanteLiga(participanteId: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  if (!RE_UUID.test(participanteId)) return null
  const url = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ escudo_url: string | null }>(
      `select case when pa.equipo_id is not null then c.escudo_url else lc.escudo_url end as escudo_url
         from liga_participantes pa
         join liga_clubes lc on lc.id = pa.liga_club_id
         left join clubes c on c.id = pa.club_id
        where pa.id = $1`,
      [participanteId]
    )
    return rows[0]?.escudo_url ?? null
  })
  if (!url) return null
  const contenido = await leerContenidoImagenClub(url)
  if (!contenido) return null
  const cuerpo = new Uint8Array(contenido).buffer
  return { cuerpo, contentType: 'image/png' }
}
