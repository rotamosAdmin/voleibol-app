import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { lunesDeLaSemana, sumarDias } from '@/lib/calendario/obtenerSemanaEntrenamientos'

const LETRA_DIA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] // índice = Date#getDay()

export type ResumenSemanalDia = {
  fecha: string
  letra: string
  diaNumero: string
  esHoy: boolean
  entrenamientos: number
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
 * semana" del Resumen de Administración — mismo criterio admin-only
 * (`es_admin()`) y misma construcción de entrenamientos (recurrentes de
 * `horarios_planificados` + puntuales) que `obtenerAgendaHoy`, extendida de
 * "hoy" a la semana natural actual (lunes-domingo, `lunesDeLaSemana`/
 * `sumarDias` de `lib/calendario/obtenerSemanaEntrenamientos`). No es
 * navegable (issue #383): siempre la semana que contiene "hoy" — el
 * parámetro `inicioSemana` existe solo para poder testear semanas
 * deterministas sin pisar datos reales de "esta semana".
 *
 * Un entrenamiento cancelado (motivo indiferente) no cuenta como
 * "programado" — mismo criterio que `obtenerProximosPartidos` con los
 * partidos cancelados. Los partidos cancelados tampoco entran en el total
 * semanal, por el mismo motivo.
 */
export async function obtenerResumenSemanal(
  usuarioId?: string,
  inicioSemana?: string
): Promise<{ resumen: ResumenSemanal | null; error: string | null }> {
  if (!usuarioId) {
    return { resumen: null, error: null }
  }

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const inicio = inicioSemana ?? lunesDeLaSemana(hoy)
  const fin = sumarDias(inicio, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicio, i))
  const inicioRango = construirFechaHora(inicio, '00:00')
  const finRango = construirFechaHora(sumarDias(fin, 1), '00:00')

  const datos = await conTransaccion(async (client) => {
    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) {
      return { error: { message: 'Solo un administrador puede ver esto' } }
    }

    const { rows: horarios } = await client.query(
      `select id, dia_semana, vigente_desde, vigente_hasta, fusionado_con_id from horarios_planificados`
    )
    const horarioIds = horarios.map((h: any) => h.id)

    const { rows: ocurrenciasCanceladas } = horarioIds.length > 0
      ? await client.query(
          'select horario_planificado_id, fecha from horarios_ocurrencias_canceladas where horario_planificado_id = any($1::uuid[]) and fecha >= $2 and fecha <= $3',
          [horarioIds, inicio, fin]
        )
      : { rows: [] as any[] }

    const { rows: sesionesRecurrentes } = horarioIds.length > 0
      ? await client.query(
          `select e.horario_planificado_id, e.fecha_hora, s.estado
           from sesiones s
           join eventos e on e.id = s.evento_id
           where e.horario_planificado_id = any($1::uuid[]) and e.fecha_hora >= $2 and e.fecha_hora < $3`,
          [horarioIds, inicioRango, finRango]
        )
      : { rows: [] as any[] }

    const { rows: sesionesPuntuales } = await client.query(
      `select e.fecha_hora, s.estado
       from sesiones s
       join eventos e on e.id = s.evento_id
       where e.horario_planificado_id is null and e.fecha_hora >= $1 and e.fecha_hora < $2`,
      [inicioRango, finRango]
    )

    const { rows: partidosSemana } = await client.query(
      `select count(*)::int as total
       from partidos p
       join eventos e on e.id = p.evento_id
       where e.fecha_hora >= $1 and e.fecha_hora < $2 and p.estado <> 'cancelado'`,
      [inicioRango, finRango]
    )

    return {
      horarios,
      ocurrenciasCanceladas,
      sesionesRecurrentes,
      sesionesPuntuales,
      totalPartidos: partidosSemana[0]?.total ?? 0,
      error: null as { message: string } | null,
    }
  }, usuarioId)

  if (datos.error) {
    return { resumen: null, error: datos.error.message }
  }

  const canceladaPorOcurrencia = new Set(
    (datos.ocurrenciasCanceladas ?? []).map((o: any) => `${o.horario_planificado_id}_${o.fecha}`)
  )
  const estadoSesionPorOcurrencia = new Map(
    (datos.sesionesRecurrentes ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s.estado])
  )
  const puntualesNoCanceladasPorFecha = new Map<string, number>()
  for (const s of datos.sesionesPuntuales ?? []) {
    if (s.estado === 'cancelada') continue
    const fecha = s.fecha_hora.slice(0, 10)
    puntualesNoCanceladasPorFecha.set(fecha, (puntualesNoCanceladasPorFecha.get(fecha) ?? 0) + 1)
  }

  const horariosVigentes = (datos.horarios ?? []).filter(
    (h: any) => !h.fusionado_con_id || h.id < h.fusionado_con_id
  )

  const dias: ResumenSemanalDia[] = diasDeLaSemana.map((fecha) => {
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    const recurrentesNoCancelados = horariosVigentes.filter((h: any) => {
      if (h.dia_semana !== diaSemanaNum) return false
      if (h.vigente_desde > fecha || (h.vigente_hasta && h.vigente_hasta < fecha)) return false
      const clave = `${h.id}_${fecha}`
      const estadoSesion = estadoSesionPorOcurrencia.get(clave)
      const cancelada = estadoSesion ? estadoSesion === 'cancelada' : canceladaPorOcurrencia.has(clave)
      return !cancelada
    })

    return {
      fecha,
      letra: LETRA_DIA[diaSemanaNum],
      diaNumero: String(Number(fecha.slice(8, 10))),
      esHoy: fecha === hoy,
      entrenamientos: recurrentesNoCancelados.length + (puntualesNoCanceladasPorFecha.get(fecha) ?? 0),
    }
  })

  return {
    resumen: {
      inicioSemana: inicio,
      finSemana: fin,
      dias,
      totalEntrenamientos: dias.reduce((suma, d) => suma + d.entrenamientos, 0),
      totalPartidos: datos.totalPartidos,
    },
    error: null,
  }
}
