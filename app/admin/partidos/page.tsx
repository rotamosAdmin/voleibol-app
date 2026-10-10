import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { exigirPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos, textoIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { obtenerPartidosAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { obtenerClasificacionesPartidos } from '@/lib/partidos/obtenerClasificacionesPartidos'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesActions'

type SearchParams = { intervalo?: string; inicio?: string; equipo?: string; jornada?: string; sede?: string; entrenador?: string }

/**
 * Pantalla de Partidos de Administración (feature #632): todos los partidos
 * del club de la semana (por defecto), del mes o de la temporada activa.
 * Destino del "Ver todos" de "Próximos partidos" del Resumen. Solo admin y
 * director técnico (`gestionarDeportivo`). Se consulta, no se edita: crear o
 * cambiar un partido sigue en la ficha de la temporada (`PartidosDeTemporada`).
 *
 * Feature #704: misma vista que la del entrenador (mockup
 * `public/Mocks/matches/Partidos_Entrenador_Desktop.png`) con todos los
 * equipos, más las pestañas Partidos / Clasificación (`./clasificacion`).
 */
export default async function PaginaPartidos({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { usuarioId } = await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const intervalo = resolverIntervaloPartidos(sp.intervalo, sp.inicio, hoy)

  const [{ partidos, equipos, entrenadores, temporada, error }, clasificacion] = await Promise.all([
    obtenerPartidosAdmin(
      usuarioId,
      intervalo.intervalo === 'temporada' ? 'temporada' : { desde: intervalo.inicio, hasta: intervalo.fin }
    ),
    obtenerClasificacionesPartidos(usuarioId, null),
  ])

  // Feature #636: solo "local"/"visitante"; cualquier otro valor, todos.
  const sede = sp.sede === 'local' || sp.sede === 'visitante' ? sp.sede : 'todos'

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        base="/admin/partidos"
        subtitulo="Todos los partidos del club y la clasificación"
        icono={<VolleyballIcon size={40} className="text-club" />}
      />

      {error && <p className="font-body text-sm text-danger">No se han podido cargar los partidos: {error}</p>}

      <PartidosExplorer
        // Remonta el explorador al cambiar de intervalo: así un "Actualizar
        // resultado" en curso o su error no se arrastran a otra semana.
        key={intervalo.intervalo === 'temporada' ? 'temporada' : `${intervalo.intervalo}-${intervalo.inicio}`}
        modo="admin"
        actualizarResultado={actualizarResultadoPartidoAction}
        ruta="/admin/partidos"
        partidos={partidos}
        equipos={equipos}
        entrenadores={entrenadores}
        clasificaciones={clasificacion.clasificaciones}
        equiposClasificacion={clasificacion.equipos}
        hrefClasificacionCompleta="/admin/partidos/clasificacion"
        intervalo={intervalo.intervalo}
        navegacion={
          intervalo.intervalo === 'temporada'
            ? null
            : { rangoTexto: textoIntervaloPartidos(intervalo), inicioAnterior: intervalo.inicioAnterior, inicioSiguiente: intervalo.inicioSiguiente }
        }
        temporadaNombre={temporada?.nombre ?? null}
        filtrosIniciales={{ equipo: sp.equipo || 'todos', jornada: sp.jornada || 'todos', sede, entrenador: sp.entrenador || 'todos' }}
      />
    </div>
  )
}
