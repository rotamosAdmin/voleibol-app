import PageHeader from '@/components/ui/PageHeader'
import WeekGrid from '@/components/ui/WeekGrid'
import type { CuadranteDia } from '@/components/ui/WeekGridDesktop'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import FiltrosCuadrante from '@/components/cuadrante/FiltrosCuadrante'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import { sumarDias, diaSemanaDe } from '@/lib/zonaHoraria'
import { rangoSemana } from '@/lib/formatoFecha'
import type { FiltrosCuadrante as Filtros } from '@/lib/calendario/parametrosCuadrante'

type EntradaDeDia = { id: string | number; tipo: string; inicioMinutos: number; finMinutos: number }

/**
 * Los 7 días del cuadrante para `WeekGrid`: cada entrada con la tarjeta que
 * monta el rol (es una función de render, no un componente, para que el árbol
 * de la página lleve ya la tarjeta y los tests de página lo lean sin renderizar).
 */
export function diasDelCuadrante<E extends EntradaDeDia>({
  diasDeLaSemana,
  hoy,
  entradasDelDia,
  tarjeta,
}: {
  diasDeLaSemana: string[]
  hoy: string
  entradasDelDia: (fecha: string) => E[]
  tarjeta: (entrada: E) => React.ReactNode
}): CuadranteDia[] {
  return diasDeLaSemana.map((fecha) => {
    const esHoy = fecha === hoy
    const diaSemanaNum = diaSemanaDe(fecha)
    return {
      fecha,
      esHoy,
      esFinDeSemana: diaSemanaNum === 0 || diaSemanaNum === 6,
      etiqueta: <EtiquetaDiaCuadrante fecha={fecha} esHoy={esHoy} />,
      eventos: entradasDelDia(fecha).map((e) => ({
        id: `${e.tipo}-${e.id}`,
        inicioMinutos: e.inicioMinutos,
        finMinutos: e.finMinutos,
        contenido: tarjeta(e),
      })),
    }
  })
}

/**
 * Pantalla del Cuadrante, común a Admin y Entrenador: cabecera, selector de
 * semana, filtros, leyenda y rejilla. Cada rol aporta sus `dias` (con las
 * tarjetas y acciones que le tocan) y, si los necesita, bloques propios
 * arriba (`antesDeLaRejilla`) y abajo (`despuesDeLaRejilla`).
 */
export default function VistaCuadrante({
  basePath,
  subtitulo,
  inicioSemana,
  sufijoFiltros,
  filtros,
  pabellones,
  entrenadores,
  dias,
  error,
  antesDeLaRejilla,
  despuesDeLaRejilla,
}: {
  basePath: string
  subtitulo: string
  inicioSemana: string
  /** Los filtros ya serializados (`&pabellon=…`), para conservarlos al cambiar de semana. */
  sufijoFiltros: string
  filtros: Filtros
  pabellones: React.ComponentProps<typeof FiltrosCuadrante>['pabellones']
  entrenadores: React.ComponentProps<typeof FiltrosCuadrante>['entrenadores']
  dias: CuadranteDia[]
  error?: string | null
  antesDeLaRejilla?: React.ReactNode
  despuesDeLaRejilla?: React.ReactNode
}) {
  const hrefSemana = (inicio: string) => `${basePath}?inicio=${inicio}${sufijoFiltros}`
  // Un fin de semana solo se muestra con «Mostrar partidos» o si ese día tiene algo real (un puntual sí se crea en sábado).
  const diasVisibles = filtros.mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana || d.eventos.length > 0)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Cuadrante" subtitulo={subtitulo} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <SelectorSemanaCuadrante
          rangoTexto={rangoSemana(inicioSemana, sumarDias(inicioSemana, 6))}
          hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
          hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
          hrefHoy={`${basePath}${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`}
        />

        <FiltrosCuadrante
          basePath={basePath}
          inicioSemana={inicioSemana}
          pabellones={pabellones}
          entrenadores={entrenadores}
          pabellonFiltro={filtros.pabellon}
          canchaFiltro={filtros.cancha}
          entrenadorFiltro={filtros.entrenador}
          mostrarPartidos={filtros.mostrarPartidos}
        />
      </div>

      {antesDeLaRejilla}

      {error && <p className="text-sm font-body text-danger">No se ha podido cargar el cuadrante: {error}</p>}

      <LeyendaTiposLiga />

      <WeekGrid dias={diasVisibles} mensajeVacio={filtros.mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined} />

      {despuesDeLaRejilla}
    </div>
  )
}
