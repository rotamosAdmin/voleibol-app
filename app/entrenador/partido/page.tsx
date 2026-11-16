import { redirect } from 'next/navigation'
import { conLecturasAgrupadas } from '@/lib/db/conTransaccion'
import { Swords } from 'lucide-react'
import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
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
import { obtenerPartidosEntrenador } from '@/lib/partidos/obtenerPartidosAdmin'
import { obtenerClasificacionesPartidos } from '@/lib/partidos/obtenerClasificacionesPartidos'
import { exigirPermiso } from '@/lib/auth/permisos'

type SearchParams = { intervalo?: string; inicio?: string; equipo?: string; jornada?: string; sede?: string; jugados?: string; tipo?: string }

/**
 * Partidos del entrenador (issue #347; rehecha en la feature #704, épica
 * #703 · mockup `docs/mockups/matches/Partidos_Entrenador_Desktop.png`):
 * la misma vista general que Admin › Partidos (Semana/Mes/Temporada,
 * filtros Equipo/Jornada/Sede), con los partidos en los que puede entrar
 * (`obtenerPartidosEntrenador`) y la clasificación de sus equipos, de una en
 * una, a la derecha. Sin pestañas: la clasificación ya está siempre a la
 * vista. Un partido pendiente abre `/entrenador/partido/[id]` (balones si
 * es en casa, reasignar, aplazar, incidencia); uno disputado, su resultado.
 */
export default async function PaginaPartidosEntrenador({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await exigirPermiso('accederEntrenador')
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')
  const sp = await searchParams

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  // Feature #807: sin `?intervalo=`, el último periodo elegido en este navegador.
  const preferido = intervaloPreferido((await cookies()).get(COOKIE_INTERVALO_PARTIDOS)?.value)
  const intervalo = resolverIntervaloPartidos(sp.intervalo ?? preferido, sp.inicio, hoy)

  const [{ partidos, equipos, temporada }, clasificacion] = await conLecturasAgrupadas(
    () =>
      Promise.all([
        obtenerPartidosEntrenador(
          usuarioId,
          rangoDelIntervalo(intervalo)
        ),
        obtenerClasificacionesPartidos(usuarioId, usuarioId),
      ]),
    usuarioId
  )

  const sede = sp.sede === 'local' || sp.sede === 'visitante' ? sp.sede : 'todos'

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        subtitulo="Consulta todos los partidos de tus equipos y la clasificación"
        icono={<Swords size={40} strokeWidth={1.75} className="text-club" aria-hidden="true" />}
      />

      <PartidosExplorer
        key={claveIntervalo(intervalo)}
        modo="entrenador"
        ruta="/entrenador/partido"
        partidos={partidos}
        equipos={equipos}
        entrenadores={[]}
        clasificaciones={clasificacion.clasificaciones}
        equiposClasificacion={clasificacion.equipos}
        intervalo={intervalo.intervalo}
        navegacion={navegacionDelIntervalo(intervalo)}
        temporadaNombre={temporada?.nombre ?? null}
        nombreClub={(await obtenerClubActual()).nombre}
        filtrosIniciales={{ equipo: sp.equipo || 'todos', jornada: sp.jornada || 'todos', sede, entrenador: 'todos', jugados: sp.jugados, tipo: sp.tipo }}
      />
    </div>
  )
}
