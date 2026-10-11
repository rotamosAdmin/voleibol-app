// Catálogo de partidos.estado — mismo valor que "partidos_estado_check" en
// docs/schema.sql (mantener en sincronía si cambia). Extraído de
// la sección Partidos de la ficha de temporada (issue #346, hoy en el módulo
// Partidos desde la feature #755) a la issue
// #347, que necesita el mismo catálogo/etiquetas/tonos desde
// app/entrenador/partido — un único origen para Admin y Entrenador en vez de
// que uno importe del otro.
export const ESTADOS_PARTIDO = [
  'pendiente_programacion',
  'confirmado',
  'finalizado',
  'solicitud_aplazamiento',
  'aplazado',
  'cancelado',
] as const

export type EstadoPartido = (typeof ESTADOS_PARTIDO)[number]

export const ETIQUETA_ESTADO_PARTIDO: Record<string, string> = {
  pendiente_programacion: 'Pendiente de programación',
  confirmado: 'Confirmado',
  finalizado: 'Finalizado',
  solicitud_aplazamiento: 'Solicitud de aplazamiento',
  aplazado: 'Aplazado',
  cancelado: 'Cancelado',
}

export const TONO_ESTADO_PARTIDO: Record<string, 'info' | 'exito' | 'advertencia' | 'error' | 'neutral'> = {
  pendiente_programacion: 'neutral',
  confirmado: 'info',
  finalizado: 'exito',
  solicitud_aplazamiento: 'advertencia',
  aplazado: 'advertencia',
  cancelado: 'error',
}
