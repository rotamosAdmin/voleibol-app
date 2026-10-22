import { Lock } from 'lucide-react'
import TrainingCard from '@/components/ui/TrainingCard'
import { textoContraRival } from '@/lib/partidos/descanso'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'
import type { EntradaRecurrenteConAcciones } from '@/lib/calendario/tiposSemanaCuadrante'
import type { EntradaPartido, EntradaPuntual } from '@/lib/calendario/entradasCuadranteEntrenador'
import BotonCancelarCuadrante from './BotonCancelarCuadrante'
import BotonDeshacerCuadrante from './BotonDeshacerCuadrante'
import type { ObjetivoCancelacion } from './actions'

export type EntradaCuadrante = EntradaRecurrenteConAcciones | EntradaPuntual | EntradaPartido

/**
 * Cancelar/deshacer de un entrenamiento (recurrente o puntual); un partido
 * no tiene acciones aquí.
 */
function AccionesEntrenamiento({ e, usuarioId }: { e: EntradaRecurrenteConAcciones | EntradaPuntual; usuarioId: string }) {
  // Bugfix #146: un entrenamiento terminado se queda como esté — ni
  // cancelar ni deshacer.
  const puedeActuar =
    !entrenamientoTerminado(e.fechaHoraISO, e.duracionMinutosEmail) &&
    (usuarioId === e.equipo?.entrenador_principal_id || usuarioId === e.equipo?.entrenador_secundario_id || usuarioId === e.entrenadorId)
  if (!puedeActuar) return undefined

  const contexto = {
    equipoNombre: e.equipo?.nombre ?? '—',
    pabellonNombre: e.cancha?.pabellones?.nombre ?? null,
    canchaNombre: e.cancha?.nombre ?? null,
    fechaHora: e.fechaHoraISO,
    duracionMinutos: e.duracionMinutosEmail ?? null,
  }
  // Un puntual siempre tiene sesión; un recurrente, solo si ya se materializó.
  const objetivo: ObjetivoCancelacion =
    e.tipo === 'puntual'
      ? { modo: 'sesion', sesionId: e.sesionId }
      : e.sesionId
        ? { modo: 'sesion', sesionId: e.sesionId }
        : { modo: 'ocurrencia', horarioId: e.horarioId, fecha: e.fecha }

  return e.cancelada ? (
    e.huecoLibre ? (
      <BotonDeshacerCuadrante objetivo={objetivo} contexto={contexto} />
    ) : (
      <span title="Hueco ocupado" aria-label="Hueco ocupado" className="shrink-0 text-text-secondary">
        <Lock size={14} aria-hidden="true" />
      </span>
    )
  ) : (
    e.estadoSesion !== 'finalizada' && <BotonCancelarCuadrante objetivo={objetivo} contexto={contexto} />
  )
}

/**
 * Tarjeta de una entrada del Cuadrante (entrenamiento recurrente, puntual o partido) con el color de su liga.
 * Es una función de render, no un componente: la página la llama directamente para que su árbol de elementos
 * lleve ya la tarjeta (y los tests de página lo lean sin renderizar).
 */
export function tarjetaEntradaCuadrante(e: EntradaCuadrante, usuarioId: string) {
  const esPartido = e.tipo === 'partido'
  const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)

  return (
    <TrainingCard
      horaInicio={e.hora.split('–')[0]}
      horaRango={e.hora}
      equipoNombre={esPartido ? textoContraRival(e.equipo?.nombre ?? '—', e.rival) : e.equipo?.nombre ?? '—'}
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
      acciones={e.tipo === 'partido' ? undefined : AccionesEntrenamiento({ e, usuarioId })}
    />
  )
}
