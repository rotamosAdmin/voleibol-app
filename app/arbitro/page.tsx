import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import PartidosLigaExplorer from '@/components/ligas/PartidosLigaExplorer'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerPartidosLiga } from '@/lib/ligas/resultadosLigaDb'

/**
 * Área del árbitro (feature #831): los partidos de todas las ligas del club,
 * con la ventana del módulo Partidos, para llevar cada uno — empezarlo, anotar
 * sus sets y finalizarlo. Solo nombres de equipo: ningún dato de personas.
 */
export default async function PaginaArbitro() {
  const { usuarioId } = await exigirPermiso('accederArbitro')

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'introducirResultadosLiga'))) return null
    return {
      partidos: await obtenerPartidosLiga(client),
      organizador: await comprobarPermiso(client, 'gestionarDeportivo'),
    }
  }, usuarioId)

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        subtitulo="Lleva los partidos de las ligas y anota sus resultados"
        icono={<VolleyballIcon size={40} className="text-club" />}
      />
      <PartidosLigaExplorer partidos={datos?.partidos ?? []} puedeAnular={datos?.organizador ?? false} />
    </div>
  )
}
