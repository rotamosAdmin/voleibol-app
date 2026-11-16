import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import { conLecturasAgrupadas } from '@/lib/db/conTransaccion'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import NuevoPartido from '@/components/partidos/NuevoPartido'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { exigirPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { cookies } from 'next/headers'
import { obtenerClubActual, obtenerZonaClub } from '@/lib/club'
import {
  COOKIE_INTERVALO_PARTIDOS,
  claveIntervalo,
  intervaloPreferido,
  navegacionDelIntervalo,
  rangoDelIntervalo,
  resolverIntervaloPartidos,
} from '@/lib/partidos/intervaloPartidos'
import { obtenerPartidosAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { obtenerClasificacionesPartidos } from '@/lib/partidos/obtenerClasificacionesPartidos'
import { obtenerOpcionesGestionPartidos } from '@/lib/partidos/obtenerOpcionesGestionPartidos'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import {
  actualizarPartido,
  cambiarEstadoPartido,
  comprobarConflictoHorarioPartido,
  crearPartido,
  guardarResultadoPartido,
  quitarResultadoPartido,
} from '@/app/admin/temporadas/partidosActions'
import type { AccionesGestionPartidos } from '@/lib/partidos/gestionPartidos'

const ACCIONES_GESTION: AccionesGestionPartidos = {
  crear: crearPartido,
  actualizar: actualizarPartido,
  cambiarEstado: cambiarEstadoPartido,
  comprobarConflicto: comprobarConflictoHorarioPartido,
  guardarResultado: guardarResultadoPartido,
  quitarResultado: quitarResultadoPartido,
}

type SearchParams = { intervalo?: string; inicio?: string; equipo?: string; jornada?: string; sede?: string; entrenador?: string; jugados?: string; tipo?: string }

/**
 * Pantalla de Partidos de Administración (feature #632): todos los partidos
 * del club del mes (por defecto desde la feature #758), de la semana o de
 * la temporada activa.
 * Destino del "Ver todos" de "Próximos partidos" del Resumen. Solo admin y
 * director técnico (`gestionarDeportivo`).
 *
 * Feature #704: misma vista que la del entrenador (mockup
 * `docs/mockups/matches/Partidos_Entrenador_Desktop.png`) con todos los
 * equipos, más las pestañas Partidos / Clasificación (`./clasificacion`).
 *
 * Feature #755: aquí se crean («+ Nuevo partido»), editan y cambian de
 * estado («Gestionar partido» en el detalle) los partidos, antes en la ficha
 * de la temporada — en los equipos de la temporada activa y abierta.
 */
export default async function PaginaPartidos({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { usuarioId } = await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  // Feature #807: sin `?intervalo=`, el último periodo elegido en este navegador.
  const preferido = intervaloPreferido((await cookies()).get(COOKIE_INTERVALO_PARTIDOS)?.value)
  const intervalo = resolverIntervaloPartidos(sp.intervalo ?? preferido, sp.inicio, hoy)

  const [{ partidos, equipos, entrenadores, temporada, error }, clasificacion, opcionesGestion] = await conLecturasAgrupadas(
    () =>
      Promise.all([
        obtenerPartidosAdmin(
          usuarioId,
          rangoDelIntervalo(intervalo)
        ),
        obtenerClasificacionesPartidos(usuarioId, null),
        obtenerOpcionesGestionPartidos(usuarioId),
      ]),
    usuarioId
  )

  // Feature #636: solo "local"/"visitante"; cualquier otro valor, todos.
  const sede = sp.sede === 'local' || sp.sede === 'visitante' ? sp.sede : 'todos'

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        base="/admin/partidos"
        subtitulo="Todos los partidos del club y la clasificación"
        icono={<VolleyballIcon size={40} className="text-club" />}
        acciones={<NuevoPartido acciones={ACCIONES_GESTION} opciones={opcionesGestion} />}
      />

      {error && <p className="font-body text-sm text-danger">No se han podido cargar los partidos: {error}</p>}

      <PartidosExplorer
        // Remonta el explorador al cambiar de intervalo: así un "Actualizar
        // resultado" en curso o su error no se arrastran a otra semana.
        key={claveIntervalo(intervalo)}
        modo="admin"
        actualizarResultado={actualizarResultadoPartidoAction}
        gestion={{ acciones: ACCIONES_GESTION, opciones: opcionesGestion }}
        ruta="/admin/partidos"
        partidos={partidos}
        equipos={equipos}
        entrenadores={entrenadores}
        clasificaciones={clasificacion.clasificaciones}
        equiposClasificacion={clasificacion.equipos}
        hrefClasificacionCompleta="/admin/partidos/clasificacion"
        intervalo={intervalo.intervalo}
        navegacion={navegacionDelIntervalo(intervalo)}
        temporadaNombre={temporada?.nombre ?? null}
        nombreClub={(await obtenerClubActual()).nombre}
        filtrosIniciales={{ equipo: sp.equipo || 'todos', jornada: sp.jornada || 'todos', sede, entrenador: sp.entrenador || 'todos', jugados: sp.jugados, tipo: sp.tipo }}
      />
    </div>
  )
}
