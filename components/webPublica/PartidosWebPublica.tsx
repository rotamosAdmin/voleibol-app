'use client'

import { useSearchParams } from 'next/navigation'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { claveIntervalo, leerIntervaloPreferidoNavegador, navegacionDelIntervalo, resolverIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { partidosDelIntervalo } from '@/lib/webPublica/partidosDelIntervalo'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type PartidosWebPublicaProps = {
  slug: string
  /** Partidos de la temporada activa de los equipos elegidos. */
  partidos: PartidoAdmin[]
  equipos: { id: string; nombre: string }[]
  clasificaciones: ClasificacionDeEquipo[]
  temporadaNombre: string | null
  /** Feature #807: para la descripción del evento de «Guardar en calendario». */
  nombreClub: string
}

/**
 * Pestaña Partidos de la web pública (feature #728): la misma vista que
 * `/admin/partidos` (`PartidosExplorer`, `modo="publico"`). Allí el
 * servidor resuelve el intervalo de `?intervalo=…&inicio=…` y vuelve a
 * consultar; aquí no hay servidor, así que se resuelve igual
 * (`resolverIntervaloPartidos`) en el navegador y se filtran los partidos
 * de la temporada que ya trae `datos.json` (`partidosDelIntervalo`).
 */
export default function PartidosWebPublica({ slug, partidos, equipos, clasificaciones, temporadaNombre, nombreClub }: PartidosWebPublicaProps) {
  const zona = useZonaClub()
  const sp = useSearchParams()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  // Feature #807: sin `?intervalo=`, el último periodo elegido en este
  // navegador (cookie; este componente solo se pinta en el navegador, bajo
  // `Suspense` por `useSearchParams`).
  const intervalo = resolverIntervaloPartidos(sp.get('intervalo') ?? leerIntervaloPreferidoNavegador(), sp.get('inicio') ?? undefined, hoy)
  const sede = sp.get('sede') === 'local' || sp.get('sede') === 'visitante' ? sp.get('sede')! : 'todos'
  const equipo = sp.get('equipo')
  // Feature #1088: el tipo de liga de cada equipo, el de sus partidos (`datos.json` no lo lleva en `equipos`).
  const tiposPorEquipo = new Map(partidos.map((p) => [p.equipoId, p.tipoLiga ?? null]))
  const equiposConTipo = equipos.map((e) => ({ ...e, tipoLiga: tiposPorEquipo.get(e.id) ?? null }))

  return (
    <PartidosExplorer
      key={claveIntervalo(intervalo)}
      modo="publico"
      ruta={`/${slug}/`}
      partidos={partidosDelIntervalo(partidos, intervalo, zona)}
      equipos={equiposConTipo}
      entrenadores={[]}
      clasificaciones={clasificaciones}
      equiposClasificacion={equipos}
      hrefClasificacionCompleta={`/${slug}/clasificacion/`}
      intervalo={intervalo.intervalo}
      navegacion={navegacionDelIntervalo(intervalo)}
      temporadaNombre={temporadaNombre}
      nombreClub={nombreClub}
      filtrosIniciales={{
        // Un equipo de la URL que no está entre los elegidos no se aplica.
        equipo: equipo && equipos.some((e) => e.id === equipo) ? equipo : 'todos',
        jornada: sp.get('jornada') || 'todos',
        sede,
        entrenador: 'todos',
        jugados: sp.get('jugados') ?? undefined,
        tipo: sp.get('tipo') ?? undefined,
      }}
    />
  )
}
