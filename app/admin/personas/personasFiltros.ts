import type { Arbitro, Deportista, Entrenador, Familia } from '@/lib/personas/listadoPersonas'

// Familia queda fuera de esta unión (issue #303): ya no es una fila por
// persona con email/estado propios, sino una unidad con varios tutores — se
// gestiona con sus propias funciones de filtrado/columnas/acciones.
export type Persona = Entrenador | Deportista | Arbitro

export const TODOS = 'todos'

/** Cuenta de la persona: el id de un entrenador ya es el de su cuenta. */
export function usuarioIdDe(persona: Persona): string | null {
  return 'usuario_id' in persona ? persona.usuario_id : persona.id
}

export function etiquetaEstado(persona: Persona): { label: string; tono: 'exito' | 'neutral' } {
  if (persona.fecha_baja) return { label: 'De baja', tono: 'neutral' }
  if (usuarioIdDe(persona) === null) return { label: 'Sin cuenta', tono: 'neutral' }
  return persona.activo ? { label: 'Activo', tono: 'exito' } : { label: 'Inactivo', tono: 'neutral' }
}

/** Valor del filtro "Estado" de entrenadores y deportistas (feature #585: también "De baja"). */
export function estadoFiltro(persona: Persona): 'activo' | 'inactivo' | 'baja' {
  if (persona.fecha_baja) return 'baja'
  return persona.activo ? 'activo' : 'inactivo'
}

/** «1 asignación», «3 asignaciones». */
export function textoAsignaciones(n: number): string {
  return `${n} ${n === 1 ? 'asignación' : 'asignaciones'}`
}

export function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

export function coincideBusqueda(nombre: string, email: string | null, username: string | null, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return nombre.toLowerCase().includes(q) || !!email?.toLowerCase().includes(q) || !!username?.toLowerCase().includes(q)
}

export function coincideBusquedaFamilia(familia: Familia, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return (
    familia.nombre.toLowerCase().includes(q) ||
    familia.hijos.some((h) => h.toLowerCase().includes(q)) ||
    familia.tutores.some(
      (t) => t.nombre.toLowerCase().includes(q) || !!t.email?.toLowerCase().includes(q) || !!t.username?.toLowerCase().includes(q)
    )
  )
}

export function opcionesDe(valores: (string | null)[], etiquetaTodos: string) {
  const unicos = Array.from(new Set(valores.filter((v): v is string => !!v))).sort()
  return [{ value: TODOS, label: etiquetaTodos }, ...unicos.map((v) => ({ value: v, label: v }))]
}

export const ESTADO_OPCIONES = [
  { value: TODOS, label: 'Todos' },
  { value: 'activo', label: 'Activo' },
  { value: 'inactivo', label: 'Inactivo' },
]

export const ESTADO_OPCIONES_PERSONAS = [...ESTADO_OPCIONES, { value: 'baja', label: 'De baja' }]
