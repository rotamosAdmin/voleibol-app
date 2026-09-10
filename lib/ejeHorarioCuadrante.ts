// Eje horario del cuadrante semanal — fijo, 16:30–01:00 (por la mañana no
// hay entrenamientos), no calculado a partir de los datos (docs/DESIGN.md
// §11, issue #203). Compartido por WeekGridDesktop y WeekGridMobile (issue
// #219) para que ambos usen exactamente el mismo eje, nunca dos cálculos
// independientes que puedan divergir.

export const PX_POR_HORA = 64
export const MINUTO_INICIO = 16 * 60 + 30
export const MINUTO_FIN = 25 * 60
export const ALTURA_TOTAL_CUADRANTE = (MINUTO_FIN - MINUTO_INICIO) * (PX_POR_HORA / 60)
export const TRAMA_FIN_DE_SEMANA =
  'repeating-linear-gradient(45deg, var(--color-line) 0, var(--color-line) 1px, transparent 1px, transparent 10px)'

export function formatoHora(minutoDelDia: number): string {
  const m = ((minutoDelDia % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// Marcas de hora en punto dentro del rango — el rango empieza en :30, así
// que la primera línea no está en el borde superior sino a los 30min.
export function marcasHoraCuadrante(): number[] {
  const marcas: number[] = []
  for (let m = Math.ceil(MINUTO_INICIO / 60) * 60; m <= MINUTO_FIN; m += 60) marcas.push(m)
  return marcas
}

export function posicionVertical(minutoDelDia: number): number {
  return (minutoDelDia - MINUTO_INICIO) * (PX_POR_HORA / 60)
}
