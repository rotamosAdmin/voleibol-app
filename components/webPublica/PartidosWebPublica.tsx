'use client'

import { useSearchParams } from 'next/navigation'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos, textoIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { partidosDelIntervalo } from '@/lib/webPublica/partidosDelIntervalo'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'

type PartidosWebPublicaProps = {
  slug: string
  /** Partidos de la temporada activa de los equipos elegidos. */
  partidos: PartidoAdmin[]
  equipos: { id: string; nombre: string }[]
  clasificaciones: ClasificacionDeEquipo[]
  temporadaNombre: string | null
}

/**
 * Pestaña Partidos de la web pública (feature #728): la misma vista que
 * `/admin/partidos` (`PartidosExplorer`, `modo="publico"`). Allí el
 * servidor resuelve el intervalo de `?intervalo=…&inicio=…` y vuelve a
 * consultar; aquí no hay servidor, así que se resuelve igual
 * (`resolverIntervaloPartidos`) en el navegador y se filtran los partidos
 * de la temporada que ya trae `datos.json` (`partidosDelIntervalo`).
 */
export default function PartidosWebPublica({ slug, partidos, equipos, clasificaciones, temporadaNombre }: PartidosWebPublicaProps) {
  const sp = useSearchParams()
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const intervalo = resolverIntervaloPartidos(sp.get('intervalo') ?? undefined, sp.get('inicio') ?? undefined, hoy)
  const sede = sp.get('sede') === 'local' || sp.get('sede') === 'visitante' ? sp.get('sede')! : 'todos'
  const equipo = sp.get('equipo')

  return (
    <PartidosExplorer
      key={intervalo.intervalo === 'temporada' ? 'temporada' : `${intervalo.intervalo}-${intervalo.inicio}`}
      modo="publico"
      ruta={`/${slug}/`}
      partidos={partidosDelIntervalo(partidos, intervalo)}
      equipos={equipos}
      entrenadores={[]}
      clasificaciones={clasificaciones}
      equiposClasificacion={equipos}
      hrefClasificacionCompleta={`/${slug}/clasificacion/`}
      intervalo={intervalo.intervalo}
      navegacion={
        intervalo.intervalo === 'temporada'
          ? null
          : { rangoTexto: textoIntervaloPartidos(intervalo), inicioAnterior: intervalo.inicioAnterior, inicioSiguiente: intervalo.inicioSiguiente }
      }
      temporadaNombre={temporadaNombre}
      filtrosIniciales={{
        // Un equipo de la URL que no está entre los elegidos no se aplica.
        equipo: equipo && equipos.some((e) => e.id === equipo) ? equipo : 'todos',
        jornada: sp.get('jornada') || 'todos',
        sede,
        entrenador: 'todos',
      }}
    />
  )
}
