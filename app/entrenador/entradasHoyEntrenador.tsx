import { type PartidoHoyEntrenador } from '@/lib/entrenador/obtenerEventosHoyEntrenador'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import StatusBadge from '@/components/ui/StatusBadge'
import { type EntradaHoyEntrenador } from '@/components/entrenador/BloqueHoyEntrenador'
import BotonDeshacerCancelacion from './BotonDeshacerCancelacion'
import BotonCancelarCuadrante from './cuadrante/BotonCancelarCuadrante'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import { canchaConPareja } from '@/lib/comparticionHorarios'
import { horaEnZona } from '@/lib/formatoFecha'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

const BADGE_ESTADO: Record<string, { texto: string; tono: 'exito' | 'advertencia' | 'error' | 'neutral' }> = {
  pendiente: { texto: 'Pendiente', tono: 'advertencia' },
  en_curso: { texto: 'En curso', tono: 'exito' },
  finalizada: { texto: 'Finalizado', tono: 'neutral' },
  cancelada: { texto: 'Cancelado', tono: 'error' },
}

/**
 * Forma común de las sesiones propias (`asegurarSesionesDeHoy`) y de las de
 * "segundo entrenador" (`SesionComoSegundoEntrenador`), que comparten
 * `agruparFusionadas`/`tarjetaSesion`: los campos de asignación solo existen
 * en las propias, de ahí que sean opcionales.
 */
export type SesionHoy = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string | null
  horario_fusionado_con_id: string | null
  /** Feature #827: equipo con el que comparte este entrenamiento. */
  horario_compartido_con_equipo?: string | null
  entrenador_asignado_id?: string | null
  entrenador_real_id?: string | null
  equipos: { nombre: string; tipo_liga: string | null; entrenador_principal_id?: string | null; entrenador_secundario_id?: string | null } | null
  canchas: { nombre: string | null; pabellones: { nombre: string | null } | null } | null
  entrenador_asignado?: { nombre: string | null } | null
  entrenador_real: { nombre: string | null } | null
  /** Issue #261: cancha de la sesión fusionada con esta, añadida por `agruparFusionadas`. */
  _canchaPareja?: string | null
}

/** Quién mira y en qué zona: lo único que las entradas de «Hoy» necesitan del contexto de la página. */
export type ContextoHoyEntrenador = { usuarioId: string; zona: string }

// Issue #261: dos sesiones de hoy cuyo horario está fusionado (issue #259)
// se presentan como una única tarjeta — se elige como "principal" la de
// id menor (regla estable, no depende del orden de la consulta) y se le
// añade el nombre de la cancha de la pareja para mostrar "Pista 1 + Pista 2".
export function agruparFusionadas(lista: SesionHoy[]) {
  const resultado: SesionHoy[] = []
  for (const s of lista) {
    const parejaId = s.horario_fusionado_con_id
    const pareja = parejaId ? lista.find((o) => o.horario_planificado_id === parejaId) : null
    if (pareja && s.id > pareja.id) continue // la pareja (id menor) ya la representa
    resultado.push(pareja ? { ...s, _canchaPareja: pareja.canchas?.nombre ?? null } : s)
  }
  return resultado
}

export function entradaSesion(sesion: SesionHoy, { usuarioId, zona }: ContextoHoyEntrenador, esComoSegundo = false): EntradaHoyEntrenador {
const badge = BADGE_ESTADO[sesion.estado] ?? { texto: sesion.estado, tono: 'neutral' as const }
const laHeCedido = !esComoSegundo && sesion.entrenador_asignado_id === usuarioId && sesion.entrenador_real_id !== usuarioId
const laEstoyCubriendo = !esComoSegundo && sesion.entrenador_real_id === usuarioId && sesion.entrenador_asignado_id !== usuarioId

// No es ni principal ni segundo del equipo según su ficha, pero la
// sesión está a su nombre (por horario planificado asignado a un
// tercero, un puntual creado para un equipo que no es suyo, o una
// reasignación) — es un entrenador temporal para esta sesión.
const esTemporal =
  !esComoSegundo &&
  sesion.equipos?.entrenador_principal_id !== usuarioId &&
  sesion.equipos?.entrenador_secundario_id !== usuarioId

const nombreEntrenadorReal = esComoSegundo
  ? sesion.entrenador_real?.nombre ?? '—'
  : sesion.entrenador_real?.nombre ?? sesion.entrenador_asignado?.nombre ?? '—'

const cancelada = sesion.estado === 'cancelada'
const finalizada = sesion.estado === 'finalizada'

const inicio = new Date(sesion.fecha_hora)
const fin = new Date(inicio.getTime() + (sesion.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS) * 60000)
// Bugfix #146: un entrenamiento terminado se queda como esté — ni
// cancelar ni deshacer.
const terminado = entrenamientoTerminado(sesion.fecha_hora, sesion.duracion_minutos)

const canchaNombre = canchaConPareja(
  sesion._canchaPareja
    ? `${sesion.canchas?.nombre ?? ''} + ${sesion._canchaPareja}`
    : sesion.canchas?.nombre ?? null,
  sesion.horario_compartido_con_equipo ?? null
)

const contextoCancelacion = {
  equipoNombre: sesion.equipos?.nombre ?? '—',
  pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
  canchaNombre: sesion.canchas?.nombre ?? null,
  fechaHora: sesion.fecha_hora,
  duracionMinutos: sesion.duracion_minutos ?? null,
}

const notaExtra =
  esComoSegundo || laHeCedido || laEstoyCubriendo || esTemporal ? (
    <>
      {esComoSegundo && (
        <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
          Lleva: {sesion.entrenador_real?.nombre ?? '—'}
        </p>
      )}
      {laHeCedido && (
        <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
          Reasignado a {sesion.entrenador_real?.nombre ?? 'otra persona'}
        </p>
      )}
      {laEstoyCubriendo && (
        <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
          Sustituyes a {sesion.entrenador_asignado?.nombre ?? 'otro entrenador'}
        </p>
      )}
      {esTemporal && !laHeCedido && !laEstoyCubriendo && (
        <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
          Entrenador temporal
        </p>
      )}
    </>
  ) : undefined

return {
  id: esComoSegundo ? `segundo-${sesion.id}` : sesion.id,
  href: cancelada ? undefined : `/entrenador/sesion/${sesion.id}`,
  tipoEtiqueta: 'Entrenamiento',
  horaInicio: horaEnZona(inicio, zona),
  horaFin: horaEnZona(fin, zona),
  equipoNombre: sesion.equipos?.nombre ?? '—',
  pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
  canchaNombre,
  entrenadorEtiqueta: `Entrenador: ${nombreEntrenadorReal}`,
  contenidoExtra: notaExtra,
  estadoBadge: <StatusBadge label={badge.texto} tono={badge.tono} solido />,
  colorBorde: coloresTipoLiga(sesion.equipos?.tipo_liga ?? null).borde,
  esPuntual: !sesion.horario_planificado_id,
  cancelada,
  motivoCancelacion: cancelada ? etiquetaMotivoCancelacion(sesion.motivo_cancelacion) : null,
  // Las sesiones como segundo entrenador no las lleva este usuario:
  // solo consulta, igual que en la sección "Como segundo entrenador"
  // anterior al rediseño.
  acciones: esComoSegundo || terminado ? undefined : cancelada ? (
    <BotonDeshacerCancelacion sesionId={sesion.id} contexto={contextoCancelacion} />
  ) : !finalizada ? (
    <BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: sesion.id }} contexto={contextoCancelacion} />
  ) : undefined,
}
}

// Issue #347: un partido de hoy va en la misma línea de tiempo que los
// entrenamientos, llevando a `/entrenador/partido/[id]`. Sin fusión
// (issue #259: exclusiva de sesiones). El dato no trae hora de fin: inicio
// y fin coinciden, igual que antes del rediseño. Feature #587: mismas
// pastillas de reasignación que las sesiones, y también "como segundo
// entrenador" (con "Lleva: X"), que en un partido sí se puede abrir — el
// segundo puede reasignarlo o pedir el aplazamiento. Feature #599: un
// partido visitante no lleva ahí sino al detalle de partido de Deportista
// ("Ver", `partidoVisitante`); reasignar/aplazar siguen en Partidos.
export function entradaPartido(partido: PartidoHoyEntrenador, { usuarioId, zona }: ContextoHoyEntrenador, esComoSegundo = false): EntradaHoyEntrenador {
  const cancelado = partido.estado === 'cancelado'
  const hora = horaEnZona(new Date(partido.fecha_hora), zona)
  const etiquetaPartido = [partido.jornada, partido.competicion].filter(Boolean).join(' · ') || 'Partido'
  const responsableNombre = partido.entrenador_real_nombre ?? partido.entrenador_asignado_nombre
  const laHeCedido = !esComoSegundo && !!partido.entrenador_real_id && partido.entrenador_id === usuarioId
  const laEstoyCubriendo = !esComoSegundo && partido.entrenador_real_id === usuarioId

  const notaExtra =
    esComoSegundo || laHeCedido || laEstoyCubriendo ? (
      <>
        {esComoSegundo && (
          <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
            Lleva: {responsableNombre ?? '—'}
          </p>
        )}
        {laHeCedido && (
          <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
            Reasignado a {partido.entrenador_real_nombre ?? 'otra persona'}
          </p>
        )}
        {laEstoyCubriendo && (
          <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
            Sustituyes a {partido.entrenador_asignado_nombre ?? 'otro entrenador'}
          </p>
        )}
      </>
    ) : undefined

  return {
    id: esComoSegundo ? `segundo-partido-${partido.id}` : `partido-${partido.id}`,
    href: cancelado ? undefined : `/entrenador/partido/${partido.id}`,
    tipoEtiqueta: 'Partido',
    horaInicio: hora,
    horaFin: hora,
    equipoNombre: textoEnfrentamiento({
      equipoNombre: partido.equipo_nombre,
      rival: partido.rival,
      posicionPropia: partido.posicion_propia,
      posicionRival: partido.posicion_rival,
    }),
    pabellonNombre: null,
    canchaNombre:
      textoLugarPartido({ esLocal: partido.es_local, pabellonNombre: partido.pabellon_nombre, canchaNombre: partido.cancha_nombre, lugar: partido.lugar }) ??
      'Visitante',
    entrenadorEtiqueta: etiquetaPartido,
    contenidoExtra: notaExtra,
    estadoBadge: (
      <StatusBadge
        label={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado}
        tono={TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral'}
        solido
      />
    ),
    colorBorde: coloresTipoLiga(partido.equipo_tipo_liga).borde,
    cancelada: cancelado,
    partidoVisitante: partido.es_local ? undefined : partido.detalle,
    conConvocatoria: partido.entrena_equipo,
    reasignacion:
      partido.es_local || partido.estado === 'finalizado'
        ? undefined
        : { entrenadorAsignadoId: partido.entrenador_id, entrenadorRealId: partido.entrenador_real_id },
  }
}
