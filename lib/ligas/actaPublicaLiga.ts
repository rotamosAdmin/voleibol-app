import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { actaSinPersonas, type ActaLigaClub } from '@/lib/partidos/actaLiga'
import { obtenerActaPartido } from './actaPartidoLigaDb'
import { obtenerPartido } from './partidosLigaVista'
import { esUuid } from '@/lib/validacion'

export type ActaPublicaLiga = {
  ligaNombre: string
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
 * solo lectura. Solo de un partido finalizado, y sin datos de personas (ni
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
    const ausenteNombre = p.ausenteId === p.localId ? p.localNombre : p.ausenteId === p.visitanteId ? p.visitanteNombre : null
    return {
      ligaNombre: p.ligaNombre,
      jornadaNumero: p.jornadaNumero,
      fechaHora: p.fechaHora,
      pabellonNombre: p.pabellonNombre,
      canchaNombre: p.canchaNombre,
      acta: actaSinPersonas({ ...acta, localNombre: p.localNombre, visitanteNombre: p.visitanteNombre, ausenteNombre }),
    }
  })
}
