import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import PartidosLigaExplorer from '@/components/ligas/PartidosLigaExplorer'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerPartidosLiga } from '@/lib/ligas/partidosLigaVista'

/**
 * Área del árbitro (feature #831): los partidos de las ligas, con la ventana
 * del módulo Partidos, para llevar cada uno — empezarlo, anotar sus sets y
 * finalizarlo. Desde la #875 un árbitro solo ve los que tiene asignados
 * (edición, jornada o partido); el organizador (admin y director técnico),
 * todos. Solo nombres de equipo: ningún dato de personas.
 */
export default async function PaginaArbitro() {
  const { usuarioId } = await exigirPermiso('accederArbitro')

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'introducirResultadosLiga'))) return null
    const organizador = await comprobarPermiso(client, 'gestionarDeportivo')
    return {
      partidos: await obtenerPartidosLiga(client, undefined, { soloAsignados: !organizador }),
      organizador,
      puedeCorregir: await comprobarPermiso(client, 'corregirPartidoFinalizadoLiga'),
    }
  }, usuarioId)

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        subtitulo="Lleva los partidos de las ligas y anota sus resultados"
        icono={<VolleyballIcon size={40} className="text-club" />}
      />
      <PartidosLigaExplorer partidos={datos?.partidos ?? []} puedeAnular={datos?.organizador ?? false}
        puedeCorregir={datos?.puedeCorregir ?? false}
        soloAsignados={!datos?.organizador} />
    </div>
  )
}
