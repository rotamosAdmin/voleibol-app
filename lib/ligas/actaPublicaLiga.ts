import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { coloresDeLiga, type ColoresLiga } from './coloresLiga'
import { actaSinPersonas, type ActaLigaClub } from '@/lib/partidos/actaLiga'
import { obtenerActaPartido } from './actaPartidoLigaDb'
import { obtenerPartido } from './partidosLigaVista'
import { esUuid } from '@/lib/validacion'

export type ActaPublicaLiga = {
  ligaNombre: string
  /** Identidad de la liga (feature #1026): la página del acta es suya, no del club organizador. */
  ligaLogoUrl: string | null
  ligaColores: ColoresLiga
  jornadaNumero: number
  /** ISO. */
  fechaHora: string
  pabellonNombre: string
  canchaNombre: string
  acta: ActaLigaClub
}

/**
 * Acta pública de un partido de liga (feature #966): la de la página
 * `/liga/acta/<id>` que enlaza la API pública. Sin sesión, como sistema y
 * solo lectura. Lleva el logotipo y los colores de la liga. Solo de un partido finalizado, y sin datos de personas (ni
 * árbitros ni correcciones), igual que el acta de la web pública. `null` si
 * el id no es válido, el partido no existe o no está finalizado.
 */
export async function obtenerActaPublicaLiga(partidoId: string): Promise<ActaPublicaLiga | null> {
  if (!esUuid(partidoId)) return null
  return conTransaccionSistema(async (client) => {
    const encontrado = await obtenerPartido(client, partidoId)
    if (!encontrado || encontrado.vista.estado !== 'finalizado') return null
    const acta = await obtenerActaPartido(client, partidoId)
    if (!acta) return null
    const p = encontrado.vista
    const { rows: liga } = await client.query<{ logo_url: string | null; color_primario: string | null; color_secundario: string | null }>(
      'select logo_url, color_primario, color_secundario from proveedores_competicion where id = $1',
      [p.ligaId]
    )
    const ausenteNombre = p.ausenteId === p.localId ? p.localNombre : p.ausenteId === p.visitanteId ? p.visitanteNombre : null
    return {
      ligaNombre: p.ligaNombre,
      ligaLogoUrl: liga[0]?.logo_url ?? null,
      ligaColores: coloresDeLiga(liga[0]?.color_primario ?? null, liga[0]?.color_secundario ?? null),
      jornadaNumero: p.jornadaNumero,
      fechaHora: p.fechaHora,
      pabellonNombre: p.pabellonNombre,
      canchaNombre: p.canchaNombre,
      acta: actaSinPersonas({ ...acta, localNombre: p.localNombre, visitanteNombre: p.visitanteNombre, ausenteNombre }),
    }
  })
}
