import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { lunesDeLaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { obtenerMiSemanaEntrenador, type EventoMiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'

const LETRA_DIA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] // índice = Date#getDay()

export type ResumenSemanalDia = {
  fecha: string
  letra: string
  diaNumero: string
  esHoy: boolean
  /** Entrenamientos no cancelados del día. */
  entrenamientos: number
  /** Partidos no cancelados del día (bugfix #618). */
  partidos: number
  /** Entrenamientos y partidos del día por hora, cancelados incluidos — para el detalle del día (bugfix #618). */
  eventos: EventoMiSemanaEntrenador[]
}

export type ResumenSemanal = {
  inicioSemana: string
  finSemana: string
  dias: ResumenSemanalDia[]
  totalEntrenamientos: number
  totalPartidos: number
}

/**
 * Carga semanal del club (issue #383, épica #377) para el bloque "Esta
 * semana" del Resumen de Administración — solo con permiso
 * `gestionarDeportivo`, semana natural actual (lunes-domingo). No es
 * navegable (issue #383): siempre la semana que contiene "hoy" — el
 * parámetro `inicioSemana` existe solo para poder testear semanas
 * deterministas sin pisar datos reales de "esta semana".
 *
 * Bugfix #618: los eventos de la semana salen de `obtenerMiSemanaEntrenador`
 * (núcleo `obtenerEventosSemanaEquipos`, el mismo de "Mi semana" de
 * Entrenador/Deportista) con todos los equipos del club, en vez de
 * consultas propias que solo repartían por día los entrenamientos (los
 * partidos iban únicamente al total) y calculaban el día de un
 * `timestamptz` con `slice(0, 10)` en UTC. Cada día cuenta entrenamientos
 * y partidos por separado y lleva la lista de eventos para su detalle.
 *
 * Un entrenamiento o partido cancelado (motivo indiferente) no cuenta como
 * "programado" — ni en el día ni en los totales — mismo criterio que
 * `obtenerProximosPartidos`; sí aparece, marcado, en el detalle del día.
 */
export async function obtenerResumenSemanal(
  usuarioId?: string,
  inicioSemana?: string
): Promise<{ resumen: ResumenSemanal | null; error: string | null }> {
  if (!usuarioId) {
    return { resumen: null, error: null }
  }

  const { fechaISO: hoy } = fechaHoyEnZonaClub(await obtenerZonaClub())
  const inicio = inicioSemana ?? lunesDeLaSemana(hoy)
  const fin = sumarDias(inicio, 6)

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { equipoIds: [] as string[], error: { message: 'Solo un administrador puede ver esto' } }
    }
    const { rows } = await client.query<{ id: string }>('select id from equipos')
    return { equipoIds: rows.map((r) => r.id), error: null as { message: string } | null }
  }, usuarioId)

  if (datos.error) {
    return { resumen: null, error: datos.error.message }
  }

  const semana = await obtenerMiSemanaEntrenador(datos.equipoIds, inicio, usuarioId)

  const dias: ResumenSemanalDia[] = semana.dias.map((dia) => {
    const activos = dia.eventos.filter((e) => !e.cancelado)
    return {
      fecha: dia.fecha,
      letra: LETRA_DIA[new Date(`${dia.fecha}T12:00:00`).getDay()],
      diaNumero: String(Number(dia.fecha.slice(8, 10))),
      esHoy: dia.esHoy,
      entrenamientos: activos.filter((e) => e.tipo === 'entrenamiento').length,
      partidos: activos.filter((e) => e.tipo === 'partido').length,
      eventos: dia.eventos,
    }
  })

  return {
    resumen: {
      inicioSemana: inicio,
      finSemana: fin,
      dias,
      totalEntrenamientos: dias.reduce((suma, d) => suma + d.entrenamientos, 0),
      totalPartidos: dias.reduce((suma, d) => suma + d.partidos, 0),
    },
    error: null,
  }
}
