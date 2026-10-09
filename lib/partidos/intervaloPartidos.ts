import { sumarDias, primerDiaDelMes } from '@/lib/zonaHoraria'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'

export const INTERVALOS_PARTIDOS = ['semana', 'mes', 'temporada'] as const
export type IntervaloPartidos = (typeof INTERVALOS_PARTIDOS)[number]

/**
 * Orden de la pantalla de Partidos (feature #632), `<columna>-<dirección>`:
 * lo eligen las cabeceras de la tabla (jornada desde la feature #696).
 * `fecha-asc` por defecto.
 */
export const ORDENES_PARTIDOS = [
  'fecha-asc',
  'fecha-desc',
  'jornada-asc',
  'jornada-desc',
  'equipo-asc',
  'equipo-desc',
  'competicion-asc',
  'competicion-desc',
] as const
export type OrdenPartidos = (typeof ORDENES_PARTIDOS)[number]

export type IntervaloResuelto =
  | {
      intervalo: 'semana' | 'mes'
      /** Primer día del intervalo (lunes o día 1), YYYY-MM-DD. */
      inicio: string
      /** Último día del intervalo, incluido, YYYY-MM-DD. */
      fin: string
      inicioAnterior: string
      inicioSiguiente: string
    }
  | { intervalo: 'temporada' }

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/

/** Suma `n` meses al día 1 de un mes (YYYY-MM-01). */
function sumarMeses(primerDia: string, n: number): string {
  const [anio, mes] = primerDia.split('-').map(Number)
  const total = anio * 12 + (mes - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

/**
 * Intervalo de la pantalla de Partidos de Administración (feature #632) a
 * partir de los `searchParams` (`?intervalo=…&inicio=…`), mismo criterio que
 * el `?inicio=` del Cuadrante: toda la aritmética de fechas en el servidor,
 * el selector `‹ Hoy ›` solo navega a la URL ya resuelta. Un `intervalo` o un
 * `inicio` no válidos caen a la semana (o al mes) de hoy; cualquier fecha
 * de `inicio` se normaliza al lunes de su semana o al día 1 de su mes.
 */
export function resolverIntervaloPartidos(intervalo: string | undefined, inicio: string | undefined, hoy: string): IntervaloResuelto {
  const tipo: IntervaloPartidos = INTERVALOS_PARTIDOS.includes(intervalo as IntervaloPartidos) ? (intervalo as IntervaloPartidos) : 'semana'
  if (tipo === 'temporada') return { intervalo: 'temporada' }

  const referencia = inicio && FECHA_ISO.test(inicio) && !Number.isNaN(new Date(`${inicio}T12:00:00`).getTime()) ? inicio : hoy

  if (tipo === 'semana') {
    const lunes = lunesDeLaSemana(referencia)
    return { intervalo: 'semana', inicio: lunes, fin: sumarDias(lunes, 6), inicioAnterior: sumarDias(lunes, -7), inicioSiguiente: sumarDias(lunes, 7) }
  }

  const dia1 = primerDiaDelMes(referencia)
  const siguiente = sumarMeses(dia1, 1)
  return { intervalo: 'mes', inicio: dia1, fin: sumarDias(siguiente, -1), inicioAnterior: sumarMeses(dia1, -1), inicioSiguiente: siguiente }
}

/** Texto del selector `‹ Hoy ›`: "5 oct – 11 oct" (semana) u "octubre de 2026" (mes). */
export function textoIntervaloPartidos(intervalo: Extract<IntervaloResuelto, { inicio: string }>): string {
  const fecha = (iso: string, opciones: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', opciones)
  if (intervalo.intervalo === 'mes') return fecha(intervalo.inicio, { month: 'long', year: 'numeric' })
  return `${fecha(intervalo.inicio, { day: 'numeric', month: 'short' })} – ${fecha(intervalo.fin, { day: 'numeric', month: 'short' })}`
}
