import { sumarDias, primerDiaDelMes } from '@/lib/zonaHoraria'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'

/** En el orden del desplegable Periodo (feature #807: Jornada, la primera). */
export const INTERVALOS_PARTIDOS = ['jornada', 'semana', 'mes', 'temporada'] as const
export type IntervaloPartidos = (typeof INTERVALOS_PARTIDOS)[number]

/** Periodo sin `?intervalo=` en la URL (feature #758: el mes, antes la semana). */
export const INTERVALO_POR_DEFECTO: IntervaloPartidos = 'mes'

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
  /**
   * Toda la temporada activa: Temporada, o Jornada (feature #807), que
   * filtra la jornada en el navegador (`lib/partidos/jornadaPartidos.ts`).
   */
  | { intervalo: 'temporada' | 'jornada' }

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
 * el selector `‹ Hoy ›` solo navega a la URL ya resuelta. Sin `intervalo` o
 * con uno no válido, `INTERVALO_POR_DEFECTO`; un `inicio` no válido cae a
 * la semana (o al mes) de hoy; cualquier fecha
 * de `inicio` se normaliza al lunes de su semana o al día 1 de su mes.
 * Jornada (feature #807) carga, como Temporada, la temporada entera: la
 * jornada se elige en el navegador.
 */
export function resolverIntervaloPartidos(intervalo: string | undefined, inicio: string | undefined, hoy: string): IntervaloResuelto {
  const tipo: IntervaloPartidos = INTERVALOS_PARTIDOS.includes(intervalo as IntervaloPartidos) ? (intervalo as IntervaloPartidos) : INTERVALO_POR_DEFECTO
  if (tipo === 'temporada' || tipo === 'jornada') return { intervalo: tipo }

  const referencia = inicio && FECHA_ISO.test(inicio) && !Number.isNaN(new Date(`${inicio}T12:00:00`).getTime()) ? inicio : hoy

  if (tipo === 'semana') {
    const lunes = lunesDeLaSemana(referencia)
    return { intervalo: 'semana', inicio: lunes, fin: sumarDias(lunes, 6), inicioAnterior: sumarDias(lunes, -7), inicioSiguiente: sumarDias(lunes, 7) }
  }

  const dia1 = primerDiaDelMes(referencia)
  const siguiente = sumarMeses(dia1, 1)
  return { intervalo: 'mes', inicio: dia1, fin: sumarDias(siguiente, -1), inicioAnterior: sumarMeses(dia1, -1), inicioSiguiente: siguiente }
}

/**
 * Texto del selector `‹ Hoy ›`: "5 oct – 11 oct" (semana) u "octubre de 2026"
 * (mes). `corto` (feature #741, panel de filtros en móvil, en media
 * columna): el mes como "oct 2026".
 */
export function textoIntervaloPartidos(intervalo: Extract<IntervaloResuelto, { inicio: string }>, corto = false): string {
  const fecha = (iso: string, opciones: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', opciones)
  if (intervalo.intervalo === 'mes') return fecha(intervalo.inicio, { month: corto ? 'short' : 'long', year: 'numeric' })
  return `${fecha(intervalo.inicio, { day: 'numeric', month: 'short' })} – ${fecha(intervalo.fin, { day: 'numeric', month: 'short' })}`
}

/** Datos que carga cada intervalo: toda la temporada activa (Temporada y Jornada) o los días de la semana/el mes, incluidos. */
export function rangoDelIntervalo(intervalo: IntervaloResuelto): { desde: string; hasta: string } | 'temporada' {
  return 'inicio' in intervalo ? { desde: intervalo.inicio, hasta: intervalo.fin } : 'temporada'
}

/** Selector `‹ Hoy ›` de Semana/Mes (`PartidosExplorer#navegacion`); `null` en Temporada y Jornada. */
export function navegacionDelIntervalo(intervalo: IntervaloResuelto) {
  return 'inicio' in intervalo
    ? { rangoTexto: textoIntervaloPartidos(intervalo), inicioAnterior: intervalo.inicioAnterior, inicioSiguiente: intervalo.inicioSiguiente }
    : null
}

/** `key` de `PartidosExplorer`: lo remonta al cambiar de intervalo (ver `app/admin/partidos/page.tsx`). */
export function claveIntervalo(intervalo: IntervaloResuelto): string {
  return 'inicio' in intervalo ? `${intervalo.intervalo}-${intervalo.inicio}` : intervalo.intervalo
}

/**
 * Feature #807: último periodo elegido en ese navegador, en una cookie (no
 * en `localStorage`) para que el servidor de la app la lea al entrar sin
 * `?intervalo=` y no tenga que cargar dos veces. La web pública, estática,
 * la lee en el navegador (`leerIntervaloPreferidoNavegador`).
 */
export const COOKIE_INTERVALO_PARTIDOS = 'partidos_intervalo'

/** El valor de la cookie si es un periodo válido; si no, `undefined` (y se aplica `INTERVALO_POR_DEFECTO`). */
export function intervaloPreferido(valor: string | undefined): IntervaloPartidos | undefined {
  return INTERVALOS_PARTIDOS.includes(valor as IntervaloPartidos) ? (valor as IntervaloPartidos) : undefined
}

export function leerIntervaloPreferidoNavegador(): IntervaloPartidos | undefined {
  if (typeof document === 'undefined') return undefined
  try {
    const par = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_INTERVALO_PARTIDOS}=`))
    return intervaloPreferido(par?.slice(COOKIE_INTERVALO_PARTIDOS.length + 1))
  } catch {
    return undefined
  }
}

/** Guarda el periodo elegido (un año, todo el sitio: la web pública vive en `/<slug>/`). */
export function guardarIntervaloPreferido(intervalo: IntervaloPartidos): void {
  try {
    document.cookie = `${COOKIE_INTERVALO_PARTIDOS}=${intervalo}; path=/; max-age=31536000; samesite=lax`
  } catch {
    // Cookies bloqueadas: sin preferencia, se entra en Mes.
  }
}
