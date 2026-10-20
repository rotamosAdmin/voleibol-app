/**
 * Saludo dinámico por franja horaria para la cabecera de Resumen (issue
 * #378). Cortes: 06:00–13:59 días, 14:00–19:59 tardes, 20:00–05:59 noches.
 * Recibe "HH:MM" (p. ej. `horaAhoraEnZonaClub(zona)`) en vez de un `Date` para
 * quedar desacoplado de la zona horaria del servidor.
 */
export type FranjaHoraria = 'dia' | 'tarde' | 'noche'

export function saludoPorHora(horaHHMM: string): { texto: string; franja: FranjaHoraria } {
  const horas = Number(horaHHMM.slice(0, 2))

  if (horas >= 6 && horas < 14) return { texto: 'Buenos días', franja: 'dia' }
  if (horas >= 14 && horas < 20) return { texto: 'Buenas tardes', franja: 'tarde' }
  return { texto: 'Buenas noches', franja: 'noche' }
}
