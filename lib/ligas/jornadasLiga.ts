import { claveCruce, type PartidoPropuesto } from './generadorJornada'

/**
 * Validación pura de una jornada de liga (feature #830): la comparten el editor
 * manual (cliente) y las Server Actions (servidor). Las mismas reglas que sigue
 * el generador, para cruces cambiados, quitados o añadidos a mano.
 */

export type PartidoJornada = PartidoPropuesto

export type ResultadoValidacionJornada = { ok: true } | { ok: false; errores: string[] }

export const MIN_PARTIDOS_POR_EQUIPO = 1
export const MAX_PARTIDOS_POR_EQUIPO = 6

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/

export type DatosJornada = {
  fecha: string
  horaInicio: string
  duracionMin: number
  partidosPorEquipo: number
}

/** Fecha `AAAA-MM-DD` real del calendario. */
export function esFechaValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const fecha = new Date(`${valor}T00:00:00Z`)
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor
}

export function validarDatosJornada(datos: Record<keyof DatosJornada, unknown>): { ok: true; datos: DatosJornada } | { ok: false; error: string } {
  if (!esFechaValida(datos.fecha)) return { ok: false, error: 'Indica una fecha válida.' }
  if (typeof datos.horaInicio !== 'string' || !HORA.test(datos.horaInicio)) return { ok: false, error: 'Indica una hora de inicio válida.' }
  const duracion = datos.duracionMin
  if (typeof duracion !== 'number' || !Number.isInteger(duracion) || duracion < 10 || duracion > 300) {
    return { ok: false, error: 'La duración de cada partido debe estar entre 10 y 300 minutos.' }
  }
  const porEquipo = datos.partidosPorEquipo
  if (
    typeof porEquipo !== 'number' ||
    !Number.isInteger(porEquipo) ||
    porEquipo < MIN_PARTIDOS_POR_EQUIPO ||
    porEquipo > MAX_PARTIDOS_POR_EQUIPO
  ) {
    return { ok: false, error: `Los partidos por equipo deben estar entre ${MIN_PARTIDOS_POR_EQUIPO} y ${MAX_PARTIDOS_POR_EQUIPO}.` }
  }
  return { ok: true, datos: { fecha: datos.fecha, horaInicio: datos.horaInicio, duracionMin: duracion, partidosPorEquipo: porEquipo } }
}

/** Hora (`HH:MM`) del partido de una franja, o `null` si pasa de medianoche. */
export function horaDeFranja(horaInicio: string, duracionMin: number, franja: number): string | null {
  const [h, m] = horaInicio.split(':').map(Number)
  const total = h * 60 + m + franja * duracionMin
  if (total >= 24 * 60) return null
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Valida los partidos de una jornada: equipos de la jornada y distintos, cancha
 * 1 o 2, una sola cosa por franja y cancha, un equipo nunca en las dos canchas
 * a la vez, ningún cruce repetido (ni en la jornada ni en las anteriores) y
 * todas las franjas dentro del día.
 */
export function validarPartidosJornada(
  partidos: ReadonlyArray<PartidoJornada>,
  contexto: {
    equipoIds: ReadonlyArray<string>
    yaCruzados: ReadonlyArray<readonly [string, string]>
    datos: Pick<DatosJornada, 'horaInicio' | 'duracionMin'>
  }
): ResultadoValidacionJornada {
  const errores: string[] = []
  const permitidos = new Set(contexto.equipoIds)
  const previos = new Set(contexto.yaCruzados.map(([a, b]) => claveCruce(a, b)))
  const cruces = new Set<string>()
  const casillas = new Set<string>()
  const equiposPorFranja = new Map<number, Set<string>>()

  partidos.forEach((p, i) => {
    const nombre = `Partido ${i + 1}`
    if (p.localId === p.visitanteId) {
      errores.push(`${nombre}: un equipo no puede jugar contra sí mismo.`)
      return
    }
    if (!permitidos.has(p.localId) || !permitidos.has(p.visitanteId)) {
      errores.push(`${nombre}: solo pueden jugar los equipos de la jornada.`)
      return
    }
    if (p.cancha !== 1 && p.cancha !== 2) errores.push(`${nombre}: la cancha debe ser la 1 o la 2.`)
    if (!Number.isInteger(p.franja) || p.franja < 0) {
      errores.push(`${nombre}: franja no válida.`)
      return
    }
    if (horaDeFranja(contexto.datos.horaInicio, contexto.datos.duracionMin, p.franja) === null) {
      errores.push(`${nombre}: termina después de medianoche.`)
    }
    const casilla = `${p.franja}-${p.cancha}`
    if (casillas.has(casilla)) errores.push(`${nombre}: ya hay otro partido en esa cancha y hora.`)
    casillas.add(casilla)

    const clave = claveCruce(p.localId, p.visitanteId)
    if (previos.has(clave)) errores.push(`${nombre}: ese cruce ya se jugó o está programado en otra jornada.`)
    else if (cruces.has(clave)) errores.push(`${nombre}: ese cruce está repetido en la jornada.`)
    cruces.add(clave)

    const enFranja = equiposPorFranja.get(p.franja) ?? new Set<string>()
    for (const id of [p.localId, p.visitanteId]) {
      if (enFranja.has(id)) errores.push(`${nombre}: un equipo no puede estar en las dos canchas a la vez.`)
      enFranja.add(id)
    }
    equiposPorFranja.set(p.franja, enFranja)
  })

  return errores.length === 0 ? { ok: true } : { ok: false, errores: [...new Set(errores)] }
}
