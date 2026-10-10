import { exigirPermiso } from '@/lib/auth/permisos'
import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ListaClasificaciones from '@/components/competiciones/ListaClasificaciones'
import { obtenerClasificacionesPartidos } from '@/lib/partidos/obtenerClasificacionesPartidos'

/**
 * Pestaña Clasificación del módulo Partidos de Administración (feature
 * #704): las clasificaciones completas de los equipos de la temporada
 * activa, varias a la vez si se quiere (`ListaClasificaciones`). Mismo
 * permiso que la pestaña Partidos.
 */
export default async function PaginaClasificacionAdmin() {
  const { usuarioId } = await exigirPermiso('gestionarDeportivo')
  const { clasificaciones, equipos } = await obtenerClasificacionesPartidos(usuarioId, null)

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        base="/admin/partidos"
        subtitulo="Todos los partidos del club y la clasificación"
        icono={<VolleyballIcon size={40} className="text-club" />}
      />
      <ListaClasificaciones
        clasificaciones={clasificaciones}
        equipos={equipos}
        descripcionVacia="Todavía no hay datos de clasificación para los equipos de la temporada activa."
      />
    </div>
  )
}
