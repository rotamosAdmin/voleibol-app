import { redirect } from 'next/navigation'
import { Swords } from 'lucide-react'
import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos, textoIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { obtenerPartidosEntrenador } from '@/lib/partidos/obtenerPartidosAdmin'
import { obtenerClasificacionesPartidos } from '@/lib/partidos/obtenerClasificacionesPartidos'

type SearchParams = { intervalo?: string; inicio?: string; equipo?: string; jornada?: string; sede?: string }

/**
 * Partidos del entrenador (issue #347; rehecha en la feature #704, épica
 * #703 · mockup `public/Mocks/matches/Partidos_Entrenador_Desktop.png`):
 * la misma vista general que Admin › Partidos (Semana/Mes/Temporada,
 * filtros Equipo/Jornada/Sede), con los partidos en los que puede entrar
 * (`obtenerPartidosEntrenador`) y la clasificación de sus equipos, de una en
 * una, a la derecha. Sin pestañas: la clasificación ya está siempre a la
 * vista. Un partido pendiente abre `/entrenador/partido/[id]` (balones si
 * es en casa, reasignar, aplazar, incidencia); uno disputado, su resultado.
 */
export default async function PaginaPartidosEntrenador({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')
  const sp = await searchParams

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const intervalo = resolverIntervaloPartidos(sp.intervalo, sp.inicio, hoy)

  const [{ partidos, equipos, temporada }, clasificacion] = await Promise.all([
    obtenerPartidosEntrenador(
      usuarioId,
      intervalo.intervalo === 'temporada' ? 'temporada' : { desde: intervalo.inicio, hasta: intervalo.fin }
    ),
    obtenerClasificacionesPartidos(usuarioId, usuarioId),
  ])

  const sede = sp.sede === 'local' || sp.sede === 'visitante' ? sp.sede : 'todos'

  return (
    <div className="flex flex-col gap-6">
      <CabeceraPartidos
        subtitulo="Consulta todos los partidos de tus equipos y la clasificación"
        icono={<Swords size={40} strokeWidth={1.75} className="text-club" aria-hidden="true" />}
      />

      <PartidosExplorer
        key={intervalo.intervalo === 'temporada' ? 'temporada' : `${intervalo.intervalo}-${intervalo.inicio}`}
        modo="entrenador"
        ruta="/entrenador/partido"
        partidos={partidos}
        equipos={equipos}
        entrenadores={[]}
        clasificaciones={clasificacion.clasificaciones}
        equiposClasificacion={clasificacion.equipos}
        intervalo={intervalo.intervalo}
        navegacion={
          intervalo.intervalo === 'temporada'
            ? null
            : { rangoTexto: textoIntervaloPartidos(intervalo), inicioAnterior: intervalo.inicioAnterior, inicioSiguiente: intervalo.inicioSiguiente }
        }
        temporadaNombre={temporada?.nombre ?? null}
        filtrosIniciales={{ equipo: sp.equipo || 'todos', jornada: sp.jornada || 'todos', sede, entrenador: 'todos' }}
      />
    </div>
  )
}
