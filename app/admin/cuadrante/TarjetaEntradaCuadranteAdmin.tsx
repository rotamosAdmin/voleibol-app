import TrainingCard from '@/components/ui/TrainingCard'
import { textoContraRival } from '@/lib/partidos/descanso'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import type { EntradaRecurrente } from '@/lib/calendario/tiposSemanaCuadrante'
import type { EntradaPartidoAdmin, EntradaPuntualAdmin } from '@/lib/calendario/entradasCuadranteAdmin'
import BotonBorrarPuntual from './BotonBorrarPuntual'

export type EntradaCuadranteAdmin = EntradaRecurrente | EntradaPuntualAdmin | EntradaPartidoAdmin

/**
 * Tarjeta de una entrada del Cuadrante de Admin (recurrente, puntual o partido) con el color de su liga.
 * Es una función de render, no un componente: la página la llama directamente para que su árbol de elementos
 * lleve ya la tarjeta (y los tests de página lo lean sin renderizar).
 */
export function tarjetaEntradaCuadranteAdmin(e: EntradaCuadranteAdmin) {
  const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)
  const esPartido = e.tipo === 'partido'
  return (
    <TrainingCard
      horaInicio={e.hora.split('–')[0]}
      horaRango={e.hora}
      equipoNombre={esPartido ? textoContraRival(e.equipo?.nombre ?? '—', e.rival) : e.equipo?.nombre ?? '—'}
      equipoHref={!esPartido && e.equipo?.id && e.equipo?.temporada_id ? `/admin/temporadas/${e.equipo.temporada_id}/equipos/${e.equipo.id}` : undefined}
      pabellonNombre={
        esPartido
          ? textoLugarPartido({ esLocal: e.esLocal, pabellonNombre: e.cancha?.pabellones?.nombre, canchaNombre: e.cancha?.nombre, lugar: e.lugar })
          : e.cancha?.pabellones?.nombre ?? null
      }
      canchaNombre={e.tipo === 'recurrente' ? e.canchaNombre ?? e.cancha?.nombre ?? null : esPartido ? null : e.cancha?.nombre ?? null}
      colorFondo={colorLiga.fondo}
      colorBorde={colorLiga.borde}
      entrenadorEtiqueta={
        esPartido
          ? e.entrenadorId
            ? `Entrenador: ${e.entrenadorNombre ?? '—'}`
            : 'Sin asignar'
          : e.entrenadorRol + (e.entrenadorRol !== 'Sin asignar' ? `: ${e.entrenadorNombre ?? '—'}` : '')
      }
      esPuntual={e.tipo === 'puntual'}
      cancelada={esPartido ? e.estado === 'cancelado' : e.cancelada}
      motivoCancelacion={!esPartido && e.cancelada ? etiquetaMotivoCancelacion(e.motivoCancelacion) : null}
      acciones={
        e.tipo === 'puntual' ? (
          <BotonBorrarPuntual sesionId={e.id} balonesPerdidos={e.balonesPerdidos ?? 0} incidenciasAbiertas={e.incidenciasAbiertas ?? 0} />
        ) : undefined
      }
    />
  )
}
