// Eje horario del cuadrante semanal. Por defecto 16:30–01:00 (los
// entrenamientos son siempre de tarde, issue #203), pero se amplía cuando
// algún evento de la semana cae fuera de esa franja — típicamente partidos
// de fin de semana por la mañana (bugfix #561: con el eje fijo quedaban con
// `top` negativo, fuera del marco del cuadrante y encima de la cabecera).
// Un único eje por semana, compartido por todas las columnas de día y por
// WeekGridDesktop y WeekGridMobile (issue #219), para que ninguna vista
// calcule el suyo por separado y puedan divergir.

export const PX_POR_HORA = 64
const MINUTO_INICIO_POR_DEFECTO = 16 * 60 + 30
const MINUTO_FIN_POR_DEFECTO = 25 * 60
export const TRAMA_FIN_DE_SEMANA =
  'repeating-linear-gradient(45deg, var(--color-line) 0, var(--color-line) 1px, transparent 1px, transparent 10px)'

export type EjeHorario = {
  inicio: number
  fin: number
}

export const EJE_HORARIO_POR_DEFECTO: EjeHorario = {
  inicio: MINUTO_INICIO_POR_DEFECTO,
  fin: MINUTO_FIN_POR_DEFECTO,
}

/**
 * Eje de la semana: la franja por defecto, ampliada hasta media hora antes
 * de la hora en punto previa al evento más temprano (mismo margen de :30
 * que el eje por defecto, para que la etiqueta de la primera hora no quede
 * cortada contra el borde superior). Por abajo basta con la hora en punto
 * posterior al evento que termina más tarde. Una semana sin eventos fuera
 * de 16:30–01:00 conserva exactamente el eje de siempre.
 */
export function calcularEjeHorario(eventos: { inicioMinutos: number; finMinutos: number }[]): EjeHorario {
  let { inicio, fin } = EJE_HORARIO_POR_DEFECTO
  for (const e of eventos) {
    if (e.inicioMinutos < inicio) inicio = Math.floor(e.inicioMinutos / 60) * 60 - 30
    if (e.finMinutos > fin) fin = Math.ceil(e.finMinutos / 60) * 60
  }
  return { inicio, fin }
}

export function alturaTotalCuadrante(eje: EjeHorario): number {
  return (eje.fin - eje.inicio) * (PX_POR_HORA / 60)
}

export function formatoHora(minutoDelDia: number): string {
  const m = ((minutoDelDia % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// Marcas de hora en punto dentro del rango — con el eje por defecto empieza
// en :30, así que la primera línea no está en el borde superior sino a los
// 30min.
export function marcasHoraCuadrante(eje: EjeHorario): number[] {
  const marcas: number[] = []
  for (let m = Math.ceil(eje.inicio / 60) * 60; m <= eje.fin; m += 60) marcas.push(m)
  return marcas
}

export function posicionVertical(minutoDelDia: number, eje: EjeHorario): number {
  return (minutoDelDia - eje.inicio) * (PX_POR_HORA / 60)
}
