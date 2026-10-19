/**
 * Asignaciones de árbitros de una liga (feature #875, épica #871). Lógica pura,
 * sin base de datos: a qué nivel se asigna un árbitro y qué partidos cubre
 * cada asignación. Las consultas y escrituras viven en `arbitrosLigaDb.ts`.
 *
 * Una asignación cubre una **edición** completa (también las jornadas y
 * partidos que se creen después), una **jornada** o un **partido** concreto.
 * Un partido puede tener varios árbitros.
 */

export type NivelAsignacion = 'edicion' | 'jornada' | 'partido'

export const NIVELES_ASIGNACION: readonly NivelAsignacion[] = ['edicion', 'jornada', 'partido']

export const ETIQUETA_NIVEL: Record<NivelAsignacion, string> = {
  edicion: 'Edición completa',
  jornada: 'Jornada',
  partido: 'Partido',
}

/** Una asignación tal como se guarda: `jornadaId` y `partidoId` a `null` es la edición completa. */
export type AsignacionArbitro = {
  personaId: string
  edicionId: string
  jornadaId: string | null
  partidoId: string | null
}

/** Lo que hace falta de un partido para saber quién lo cubre. */
export type PartidoCubierto = { id: string; edicionId: string; jornadaId: string }

export function nivelDe(asignacion: Pick<AsignacionArbitro, 'jornadaId' | 'partidoId'>): NivelAsignacion {
  if (asignacion.partidoId !== null) return 'partido'
  if (asignacion.jornadaId !== null) return 'jornada'
  return 'edicion'
}

/** ¿La asignación cubre el partido? (edición completa, su jornada o ese partido). */
export function cubrePartido(asignacion: AsignacionArbitro, partido: PartidoCubierto): boolean {
  if (asignacion.edicionId !== partido.edicionId) return false
  return (
    (asignacion.jornadaId === null && asignacion.partidoId === null) ||
    asignacion.jornadaId === partido.jornadaId ||
    asignacion.partidoId === partido.id
  )
}

/** ¿Alguna de las asignaciones cubre el partido? */
export function algunaCubrePartido(asignaciones: readonly AsignacionArbitro[], partido: PartidoCubierto): boolean {
  return asignaciones.some((a) => cubrePartido(a, partido))
}

export function esNivelAsignacion(valor: unknown): valor is NivelAsignacion {
  return NIVELES_ASIGNACION.some((n) => n === valor)
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Entrada de una asignación (nivel, objetivos y personas) validada, o el error que devolver. */
export function validarEntradaAsignacion(
  nivel: unknown,
  objetivoIds: unknown,
  personaIds: unknown
): { ok: true; nivel: NivelAsignacion; objetivoIds: string[]; personaIds: string[] } | { ok: false; error: string } {
  if (!esNivelAsignacion(nivel)) return { ok: false, error: 'El nivel de la asignación no es válido.' }
  if (!Array.isArray(objetivoIds) || objetivoIds.length === 0 || !objetivoIds.every((id) => typeof id === 'string' && RE_UUID.test(id))) {
    return { ok: false, error: 'Elige qué se arbitra.' }
  }
  if (!Array.isArray(personaIds) || !personaIds.every((id) => typeof id === 'string' && RE_UUID.test(id))) {
    return { ok: false, error: 'La persona no es válida.' }
  }
  return { ok: true, nivel, objetivoIds: Array.from(new Set(objetivoIds as string[])), personaIds: Array.from(new Set(personaIds as string[])) }
}

/** Asignación con el nombre del árbitro, tal como se lista en la ventana de la competición. */
export type AsignacionConNombre = { personaId: string; nombre: string; jornadaId: string | null; partidoId: string | null }

/**
 * Árbitros que cubren un partido de la edición: los de la edición completa,
 * los de su jornada y los suyos, sin repetir a quien lo es por varios niveles.
 */
export function arbitrosDelPartido(asignaciones: readonly AsignacionConNombre[], partido: { id: string; jornadaId: string }): { personaId: string; nombre: string }[] {
  const vistos = new Map<string, string>()
  for (const a of asignaciones) {
    const cubre = (a.jornadaId === null && a.partidoId === null) || a.jornadaId === partido.jornadaId || a.partidoId === partido.id
    if (cubre && !vistos.has(a.personaId)) vistos.set(a.personaId, a.nombre)
  }
  return [...vistos.entries()].map(([personaId, nombre]) => ({ personaId, nombre }))
}
