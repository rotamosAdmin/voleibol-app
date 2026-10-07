import PageHeader from '@/components/ui/PageHeader'
import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { ORDENES_PARTIDOS, resolverIntervaloPartidos, textoIntervaloPartidos, type OrdenPartidos } from '@/lib/partidos/intervaloPartidos'
import { obtenerPartidosAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import PartidosExplorer from './PartidosExplorer'

type SearchParams = { intervalo?: string; inicio?: string; equipo?: string; jornada?: string; sede?: string; entrenador?: string; orden?: string }

/**
 * Pantalla de Partidos de Administración (feature #632): todos los partidos
 * del club de la semana (por defecto), del mes o de la temporada activa.
 * Destino del "Ver todos" de "Próximos partidos" del Resumen. Solo admin y
 * director técnico (`gestionarDeportivo`). Se consulta, no se edita: crear o
 * cambiar un partido sigue en la ficha de la temporada (`PartidosDeTemporada`).
 */
export default async function PaginaPartidos({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const intervalo = resolverIntervaloPartidos(sp.intervalo, sp.inicio, hoy)

  const { partidos, equipos, entrenadores, temporada, error } = await obtenerPartidosAdmin(
    usuarioId,
    intervalo.intervalo === 'temporada' ? 'temporada' : { desde: intervalo.inicio, hasta: intervalo.fin }
  )

  // Feature #636: solo "local"/"visitante"; cualquier otro valor, todos.
  const sede = sp.sede === 'local' || sp.sede === 'visitante' ? sp.sede : 'todos'
  const orden: OrdenPartidos = ORDENES_PARTIDOS.includes(sp.orden as OrdenPartidos) ? (sp.orden as OrdenPartidos) : 'fecha-asc'

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Partidos" subtitulo="Todos los partidos del club, por semana, mes o temporada" />

      {error && <p className="font-body text-sm text-danger">No se han podido cargar los partidos: {error}</p>}

      <PartidosExplorer
        // Remonta el explorador al cambiar de intervalo: así un "Actualizar
        // resultado" en curso o su error no se arrastran a otra semana.
        key={intervalo.intervalo === 'temporada' ? 'temporada' : `${intervalo.intervalo}-${intervalo.inicio}`}
        partidos={partidos}
        equipos={equipos}
        entrenadores={entrenadores}
        intervalo={intervalo.intervalo}
        navegacion={
          intervalo.intervalo === 'temporada'
            ? null
            : { rangoTexto: textoIntervaloPartidos(intervalo), inicioAnterior: intervalo.inicioAnterior, inicioSiguiente: intervalo.inicioSiguiente }
        }
        temporadaNombre={temporada?.nombre ?? null}
        filtrosIniciales={{ equipo: sp.equipo || 'todos', jornada: sp.jornada || 'todos', sede, entrenador: sp.entrenador || 'todos', orden }}
      />
    </div>
  )
}
