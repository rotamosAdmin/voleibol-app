import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'

/**
 * Techdebt #697: tipos de fila de las consultas del motor. `date`,
 * `timestamptz` y `time` llegan como texto (`lib/db/pool.ts` no los
 * convierte), así que se tipan como `string`, tal como llegan.
 */

/** Fila de `horarios_planificados` con su equipo y su cancha/pabellón, aplanada. */
export type FilaHorarioPlanificado = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  vigente_desde: string
  vigente_hasta: string | null
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  compartido_con_equipo: string | null
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_temporada_id: string
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  // left join: nulos si no hubiera cancha/pabellón.
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
}

/** Horario recurrente con su equipo y su cancha/pabellón embebidos. */
export type HorarioSemana = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  vigente_desde: string
  vigente_hasta: string | null
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  /** Feature #827: equipo con el que comparte este entrenamiento (misma cancha y franja). */
  compartido_con_equipo?: string | null
  equipos: {
    id: string
    nombre: string
    tipo_liga: string | null
    categoria: string | null
    temporada_id: string
    entrenador_principal_id: string | null
    entrenador_secundario_id: string | null
  }
  canchas: {
    id: string | null
    nombre: string | null
    pabellones: { id: string | null; nombre: string | null; direccion: string | null }
  }
}

/** Fila de `horarios_ocurrencias_canceladas`. */
export type OcurrenciaCancelada = {
  horario_planificado_id: string
  fecha: string
  motivo: string
}

/** Sesión ya materializada de un horario recurrente, con su evento. */
export type SesionMaterializada = {
  id: string
  evento_id: string
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string
  fecha_hora: string
  entrenador_real_id: string | null
  duracion_minutos: number | null
}

/**
 * Fila de la RPC `cuadrante_entrenamientos_puntuales()`
 * (`obtenerPuntualesCuadrante()`, en `lecturasCuadrante.ts`). Sus joins son
 * internos: equipo, cancha y pabellón no llegan nulos.
 */
export type FilaPuntualCuadrante = {
  id: string
  fecha_hora: string
  estado: string
  motivo_cancelacion: string | null
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  entrenador_principal_nombre: string | null
  entrenador_real_id: string | null
  pabellon_id: string
  pabellon_nombre: string
  cancha_id: string
  cancha_nombre: string
  duracion_minutos: number | null
  equipo_id: string
}

/**
 * Fila de los partidos de la semana de los cuadrantes de Admin y Entrenador
 * (`obtenerPartidosSemanaCuadrante()`), con su equipo y su cancha/pabellón.
 */
export type FilaPartidoCuadrante = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  entrenador_id: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  // left join: nulos sin cancha (p. ej. partido de visitante).
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  /** Feature #841: canchas que ocupa el partido (`canchas_ocupadas_evento()`); vacío si no ocupa ninguna. */
  canchas_ocupadas: string[]
}

/** Cancha embebida en las entradas puntuales y de partido de los cuadrantes. */
export type CanchaCuadrante = {
  id: string | null
  nombre: string | null
  pabellones: { id: string | null; nombre: string | null }
  /** Feature #841: solo en los partidos — todas las canchas que ocupa (el pabellón entero, varias o una). */
  ocupadas?: string[]
}

/**
 * Entradas de horarios recurrentes de un día concreto: filtra por
 * `dia_semana`/vigencia, colapsa un par fusionado (issue #261) en una única
 * entrada, y resuelve estado/entrenador real superpuesto.
 *
 * `paraAcciones` añade los campos que solo necesitan las pantallas con
 * acciones de cancelar/deshacer (`app/entrenador/cuadrante`): hueco libre,
 * el objetivo de la pareja fusionada, y los datos para el email de
 * hueco liberado/ocupado (issue #99). Sin él, se devuelve el subconjunto de
 * solo lectura que usan admin y deportista/familia.
 */
export type ContextoEntradasRecurrentes = {
  sesionesPorOcurrencia: Map<string, SesionMaterializada>
  motivoOcurrenciaPorClave: Map<string, string>
  nombrePorEntrenadorId: Map<string, string>
  huecoLibrePorSesion?: Map<string, boolean>
  huecoLibrePorOcurrencia?: Map<string, boolean>
  paraAcciones?: boolean
  /** Zona del club; solo la usa `paraAcciones` (`fechaHoraISO`). */
  zona?: string
}

/** Entrada de solo lectura (admin, deportista/familia). */
export type EntradaRecurrente = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'recurrente'
  equipo: HorarioSemana['equipos']
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: HorarioSemana['canchas']
  canchaNombre: string | null
  cancelada: boolean
  motivoCancelacion: string | null
  eventoId: string | null
  horarioPlanificadoId: string
}

/** Entrada con los campos extra de `paraAcciones` (entrenador). */
export type EntradaRecurrenteConAcciones = EntradaRecurrente & {
  huecoLibre: boolean | undefined
  sesionId: string | null
  estadoSesion: string | null
  horarioId: string
  fecha: string
  duracionMinutosEmail: number
  fechaHoraISO: string
}
