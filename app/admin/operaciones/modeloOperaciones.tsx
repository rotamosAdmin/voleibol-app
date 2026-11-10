import type { ReactNode } from 'react'
import { TriangleAlert, ListChecks, Bell, Send, type LucideIcon } from 'lucide-react'

export type OperacionRow = {
  id: string
  tipo: 'incidencia' | 'tarea' | 'alerta' | 'solicitud'
  estado: 'abierta' | 'resuelta'
  prioridad: string | null
  areaResponsable: string
  responsableId: string | null
  responsableNombre: string | null
  creadorNombre: string | null
  fechaHora: string
  descripcion: string | null
  contexto: string
  resueltaEn: string | null
  resueltaPorNombre: string | null
  /** Solo para tipo='incidencia' (docs/DATABASE.md: sin equivalente en "operaciones" para el resto de tipos). */
  incidenciaSubtipo: string | null
  // La foto (bucket privado, techdebt #590) no viaja con la fila: el modal
  // pide su URL firmada al abrirse (`obtenerUrlFotoIncidencia`).
  tieneFoto: boolean
  fotoError: string | null
  /**
   * Feature #646: solicitud de restablecimiento de contraseña abierta y
   * quien mira tiene `gestionarPersonas` — el detalle ofrece "Generar
   * contraseña temporal" (opcional: los datos de prueba antiguos no lo traen).
   */
  contrasenaTemporalDisponible?: boolean
}

export const TODOS = 'todos'
export const SIN_PRIORIDAD = 'sin-prioridad'

// Lista fija (CHECK "operaciones_area_responsable_check" de docs/schema.sql)
// — "hoy todo cae en Admin" (decisión del análisis #290), el filtro ya deja
// preparada la restricción por rol cuando existan más roles con acceso real.
export const AREAS = ['Dirección', 'Dirección Técnica', 'Administración', 'Tesorería', 'Material', 'Comunicación', 'Mantenimiento'] as const

// Subtipo fino de una incidencia (incidencias.tipo) — trasladado de la
// antigua /admin/incidencias (issue #333). Distinto de operaciones.tipo,
// que es solo el discriminador grueso incidencia/tarea/alerta/solicitud.
export const SUBTIPOS_INCIDENCIA: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
  cierre_recurso: 'Cierre de instalación',
}

export const TIPO_INFO: Record<OperacionRow['tipo'], { etiqueta: string; icono: ReactNode; Icono: LucideIcon; tono: 'error' | 'info' | 'advertencia' | 'neutral' }> = {
  // TriangleAlert es el icono contractual de incidencias (docs/DESIGN.md) —
  // tarea/alerta/solicitud (issues #334-336) no tienen icono fijado
  // todavía, elegidos aquí sin pisar ningún icono ya reservado.
  incidencia: { etiqueta: 'Incidencia', icono: <TriangleAlert size={14} />, Icono: TriangleAlert, tono: 'error' },
  tarea: { etiqueta: 'Tarea', icono: <ListChecks size={14} />, Icono: ListChecks, tono: 'info' },
  alerta: { etiqueta: 'Alerta', icono: <Bell size={14} />, Icono: Bell, tono: 'advertencia' },
  solicitud: { etiqueta: 'Solicitud', icono: <Send size={14} />, Icono: Send, tono: 'neutral' },
}

export const TONOS_TIPO: Record<string, string> = {
  error: 'bg-danger/10 text-danger',
  info: 'bg-info/10 text-info',
  advertencia: 'bg-competicion/20 text-ink',
  neutral: 'bg-line/40 text-text-secondary',
}

export function tonoPrioridad(valor: string): 'error' | 'advertencia' | 'neutral' {
  const v = valor.toLowerCase()
  if (v === 'alta') return 'error'
  if (v === 'media') return 'advertencia'
  return 'neutral'
}

export function coincideBusqueda(op: OperacionRow, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return (op.descripcion ?? '').toLowerCase().includes(q) || op.contexto.toLowerCase().includes(q)
}

export function opcionesPrioridad(valores: (string | null)[]) {
  const unicas = Array.from(new Set(valores.filter((v): v is string => !!v))).sort()
  const opciones: { value: string; label: string }[] = [{ value: TODOS, label: 'Todas' }, ...unicas.map((v) => ({ value: v, label: v }))]
  if (valores.some((v) => !v)) opciones.push({ value: SIN_PRIORIDAD, label: 'Sin prioridad' })
  return opciones
}

/** Etiqueta del subtipo de una incidencia, o `null` si no es una incidencia con subtipo. */
export function subtipoDe(op: OperacionRow): string | null {
  return op.tipo === 'incidencia' && op.incidenciaSubtipo ? SUBTIPOS_INCIDENCIA[op.incidenciaSubtipo] ?? op.incidenciaSubtipo : null
}
