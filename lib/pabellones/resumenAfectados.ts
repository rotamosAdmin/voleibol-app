import { nombreDia } from '@/lib/diasSemana'
import { formatoFecha } from '@/lib/formatoFecha'

export type FilaAfectado = {
  equipo_id: string
  equipo_nombre: string
  cancha_id: string
  cancha_nombre: string
  origen: 'planificado' | 'puntual'
  dia_semana: number | null
  hora_inicio: string | null
  sesion_id: string | null
  fecha_hora: string | null
}

// Snapshot de texto en el momento del cierre (issue #258): el admin necesita
// una foto de a quién avisar ya mismo, no una lista que se recalcule sola si
// el horario cambia mientras el cierre sigue abierto. La hora de los
// entrenamientos puntuales va en la zona del club, no en la del proceso
// (UTC en Vercel).
export function construirResumenAfectados(filas: FilaAfectado[], zona: string): string {
  if (filas.length === 0) return 'No hay equipos con entrenamientos futuros en este recurso.'

  const equipos = [...new Set(filas.map((f) => f.equipo_nombre))]
  const lineas = filas.map((f) =>
    f.origen === 'planificado'
      ? `- ${f.equipo_nombre} — ${nombreDia(f.dia_semana!)} ${f.hora_inicio!.slice(0, 5)} (${f.cancha_nombre}, horario planificado)`
      : `- ${f.equipo_nombre} — ${formatoFecha(f.fecha_hora, zona)} (${f.cancha_nombre}, entrenamiento puntual)`
  )

  return `Equipos afectados (${equipos.length}): ${equipos.join(', ')}.\n${lineas.join('\n')}`
}
