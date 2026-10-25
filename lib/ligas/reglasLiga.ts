// Ligas organizadas por el club (feature #828, Torneos y Ligas): validación
// pura de una liga y de las reglas de su edición, compartida por los
// formularios (aviso junto al campo) y las Server Actions de
// app/admin/ligas/actions.ts — la única validación que cuenta. Sin
// dependencias de servidor: acaba en el bundle del navegador.

/** Formato único de la fase I: cada cruce se juega como mucho una vez. Ida y vuelta es la #238. */
export const FORMATO_LIGA = 'solo_ida'

export type ReglasLiga = {
  setsPartido: number
  puntosSet: number
  puntosSetDecisivo: number
  diferenciaMinima: number
  duracionPartidoMin: number
  /** Tiempos muertos que puede pedir cada equipo en un set (feature #1019). */
  tiemposMuertosSet: number
}

export type CampoReglaLiga = keyof ReglasLiga

/** Valores de un alta nueva (mismos `DEFAULT` que `liga_ediciones`). */
export const REGLAS_LIGA_POR_DEFECTO: ReglasLiga = {
  setsPartido: 3,
  puntosSet: 25,
  puntosSetDecisivo: 15,
  diferenciaMinima: 2,
  duracionPartidoMin: 60,
  tiemposMuertosSet: 2,
}

export const SETS_PARTIDO_PERMITIDOS = [1, 3, 5] as const

export const ETIQUETA_REGLA_LIGA: Record<CampoReglaLiga, string> = {
  setsPartido: 'Sets por partido',
  puntosSet: 'Puntos para ganar un set',
  puntosSetDecisivo: 'Puntos del set de desempate',
  diferenciaMinima: 'Diferencia mínima',
  duracionPartidoMin: 'Duración del partido (minutos)',
  tiemposMuertosSet: 'Tiempos muertos por set',
}

// Mismos límites que los CHECK de `liga_ediciones` (migración 828).
const LIMITES: Record<Exclude<CampoReglaLiga, 'setsPartido'>, { minimo: number; maximo: number }> = {
  puntosSet: { minimo: 1, maximo: 99 },
  puntosSetDecisivo: { minimo: 1, maximo: 99 },
  diferenciaMinima: { minimo: 1, maximo: 10 },
  duracionPartidoMin: { minimo: 10, maximo: 300 },
  tiemposMuertosSet: { minimo: 0, maximo: 5 },
}

export const LONGITUD_MAXIMA_NOMBRE_LIGA = 80

export type ErroresReglasLiga = Partial<Record<CampoReglaLiga, string>>

export type ResultadoValidacionReglas =
  | { ok: true; reglas: ReglasLiga }
  | { ok: false; errores: ErroresReglasLiga }

/** Entero de un valor del formulario (texto o número), o `null` si no lo es. */
function entero(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isInteger(valor) ? valor : null
  if (typeof valor !== 'string' || !/^\d+$/.test(valor.trim())) return null
  return Number(valor.trim())
}

/**
 * Valida las reglas de una edición. Solo lee los campos conocidos (cualquier
 * otra clave de un payload manipulado se ignora). El set de desempate no
 * puede pedir más puntos que un set normal.
 */
export function validarReglasLiga(entrada: unknown): ResultadoValidacionReglas {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const errores: ErroresReglasLiga = {}
  const reglas = {} as ReglasLiga

  const sets = entero(origen.setsPartido)
  if (sets === null || !(SETS_PARTIDO_PERMITIDOS as readonly number[]).includes(sets)) {
    errores.setsPartido = `Elige ${SETS_PARTIDO_PERMITIDOS.join(', ')} sets.`
  } else {
    reglas.setsPartido = sets
  }

  for (const campo of Object.keys(LIMITES) as (keyof typeof LIMITES)[]) {
    const { minimo, maximo } = LIMITES[campo]
    const valor = entero(origen[campo])
    if (valor === null || valor < minimo || valor > maximo) {
      errores[campo] = `Introduce un número entero entre ${minimo} y ${maximo}.`
    } else {
      reglas[campo] = valor
    }
  }

  if (!errores.puntosSet && !errores.puntosSetDecisivo && reglas.puntosSetDecisivo > reglas.puntosSet) {
    errores.puntosSetDecisivo = 'No puede superar los puntos de un set normal.'
  }

  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, reglas }
}

/** Nombre de la liga recortado y sin espacios repetidos, o el error. */
export function validarNombreLiga(entrada: unknown): { ok: true; nombre: string } | { ok: false; error: string } {
  const nombre = typeof entrada === 'string' ? entrada.trim().replace(/\s+/g, ' ') : ''
  if (nombre === '') return { ok: false, error: 'El nombre es obligatorio.' }
  if (nombre.length > LONGITUD_MAXIMA_NOMBRE_LIGA) {
    return { ok: false, error: `Máximo ${LONGITUD_MAXIMA_NOMBRE_LIGA} caracteres.` }
  }
  return { ok: true, nombre }
}

/** Resumen de una línea para el listado: «3 sets · 25 pts (15 el desempate) · dif. 2 · 60 min · 2 t. muertos». */
export function resumenReglasLiga(reglas: ReglasLiga): string {
  return `${reglas.setsPartido} sets · ${reglas.puntosSet} pts (${reglas.puntosSetDecisivo} el desempate) · dif. ${reglas.diferenciaMinima} · ${reglas.duracionPartidoMin} min · ${reglas.tiemposMuertosSet} t. muertos`
}
