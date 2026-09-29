import { conTransaccion } from '@/lib/db/conTransaccion'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerHorariosYEstadoReal, entradasRecurrentesDelDia, lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import type { ProximoEntrenamientoDeportista } from './obtenerProximoEntrenamientoDeportista'
import type { ProximoPartidoDeportista } from './obtenerProximoPartidoDeportista'

export { lunesDeLaSemana }

export type EstadoDiaMiSemana = 'ninguno' | 'activo' | 'cancelado'

export type DiaMiSemana = {
  fecha: string
  esHoy: boolean
  entrenamientoEstado: EstadoDiaMiSemana
  partidoEstado: EstadoDiaMiSemana
  /** El entrenamiento a abrir si se pulsa la mitad de entrenamiento del día — el más próximo entre los activos, o el cancelado si todos lo están. `null` si `entrenamientoEstado` es 'ninguno'. */
  entrenamientoDetalle: ProximoEntrenamientoDeportista | null
  /** Mismo criterio que `entrenamientoDetalle`, para la mitad de partido. */
  partidoDetalle: ProximoPartidoDeportista | null
}

type CandidatoEntrenamiento = ProximoEntrenamientoDeportista & { cancelado: boolean }
type CandidatoPartido = ProximoPartidoDeportista & { cancelado: boolean }

/**
 * Datos de "Mi semana" (issue #439, épica #430) — resumen de 7 días
 * (lunes-domingo) con entrenamientos y partidos de cualquiera de los
 * equipos del deportista, para la tarjeta compacta `MiSemanaCard` (no
 * sustituye a `/deportista/calendario`, que sigue siendo el detalle
 * completo). Parametrizada por semana (`inicioSemana`, navegable con
 * `<`/`>`), así que no forma parte del bundle de `obtenerDashboardDeportista`
 * — mismo criterio ya fijado ahí para `/deportista/calendario`.
 *
 * Los entrenamientos se construyen con los mismos helpers que
 * `obtenerProximoEntrenamientoDeportista` (`obtenerHorariosYEstadoReal` +
 * `entradasRecurrentesDelDia` para recurrentes; `sesiones`/`eventos`
 * directo para puntuales) en vez de reutilizar
 * `lib/calendario/obtenerSemanaEntrenamientos.ts`: esa función resuelve los
 * puntuales con la RPC `cuadrante_entrenamientos_puntuales()`, que no
 * expone `evento_id` (solo `sesiones.id`) y no permite abrir el modal de
 * detalle de asistencia al pulsar un día. A diferencia de
 * `obtenerProximoEntrenamientoDeportista`/`obtenerProximoPartidoDeportista`,
 * aquí no se descartan ni los eventos pasados ni los cancelados: la semana
 * completa (incluida la parte ya transcurrida) y su estado real es
 * justamente lo que se muestra.
 *
 * Un día con entrenamiento Y partido a la vez (decisión explícita del
 * usuario, caso no cubierto por el mockup `public/components/miSemana.png`)
 * no elige uno: `MiSemanaCard` divide la franja de estado del día en dos
 * mitades independientes, una por tipo.
 */
export async function obtenerMiSemanaDeportista(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId?: string
): Promise<{ dias: DiaMiSemana[] }> {
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  if (equipoIds.length === 0) {
    return {
      dias: diasDeLaSemana.map((fecha) => ({
        fecha,
        esHoy: fecha === hoy,
        entrenamientoEstado: 'ninguno',
        partidoEstado: 'ninguno',
        entrenamientoDetalle: null,
        partidoDetalle: null,
      })),
    }
  }

  const finSemana = sumarDias(inicioSemana, 6)
  const inicioVentanaHora = construirFechaHora(inicioSemana, '00:00')
  const finVentanaHora = construirFechaHora(sumarDias(finSemana, 1), '00:00')

  const { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales, partidosFilas } = await conTransaccion(async (client) => {
    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      equipoIds,
      inicioSemana,
      finSemana,
    })

    const { rows: puntuales } = await client.query(
      `select
         s.id, s.evento_id, s.estado, e.fecha_hora, e.duracion_minutos,
         eq.id as equipo_id, eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.horario_planificado_id is null
         and e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= $2 and e.fecha_hora < $3`,
      [equipoIds, inicioVentanaHora, finVentanaHora]
    )

    const { rows: partidosFilas } = await client.query(
      `select
         p.id, p.evento_id, p.rival, p.es_local, p.lugar, p.direccion, p.estado, p.jornada,
         p.origen, p.club_id_externo, p.rival_club_id_externo,
         e.fecha_hora, e.duracion_minutos,
         eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
         c.grupo as competicion_grupo, c.tipo_competicion,
         pc.code as proveedor_code,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join competiciones c on c.id = p.competicion_id
       left join proveedores_competicion pc on pc.id = c.proveedor_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= $2 and e.fecha_hora < $3`,
      [equipoIds, inicioVentanaHora, finVentanaHora]
    )

    return { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales, partidosFilas }
  }, usuarioId)

  const motivoOcurrenciaPorClave = new Map(
    (ocurrenciasCanceladas ?? []).map((o: any) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo])
  )
  const sesionesPorOcurrencia = new Map(
    (sesionesMaterializadas ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s])
  )

  const entrenamientosPorFecha = new Map<string, CandidatoEntrenamiento[]>()
  const agregar = (fecha: string, c: CandidatoEntrenamiento) => {
    entrenamientosPorFecha.set(fecha, [...(entrenamientosPorFecha.get(fecha) ?? []), c])
  }

  for (const fecha of diasDeLaSemana) {
    for (const e of entradasRecurrentesDelDia(fecha, horarios ?? [], {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId: new Map(),
    }) as any[]) {
      const [horaInicio, horaFin] = e.hora.split('–')
      agregar(fecha, {
        fecha,
        horaInicio,
        horaFin,
        equipoId: e.equipo?.id,
        equipoNombre: e.equipo?.nombre ?? '—',
        pabellonId: e.cancha?.pabellones?.id ?? null,
        pabellonNombre: e.cancha?.pabellones?.nombre ?? null,
        pabellonDireccion: e.cancha?.pabellones?.direccion ?? null,
        canchaNombre: e.canchaNombre ?? null,
        esPuntual: false,
        eventoId: e.eventoId,
        horarioPlanificadoId: e.horarioPlanificadoId,
        respuestaActual: null,
        cancelado: e.cancelada,
      })
    }
  }

  for (const s of puntuales) {
    // fecha_hora llega en UTC (lib/db/pool.ts no parsea TIMESTAMPTZ) — hay
    // que convertir a la zona del club para el día de calendario correcto,
    // no hacer slice(0, 10) a pelo (mismo hallazgo que la issue #454).
    const fecha = fechaHoyEnZonaClub(new Date(s.fecha_hora)).fechaISO
    if (!diasDeLaSemana.includes(fecha)) continue
    const horaInicio = new Date(s.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = s.duracion_minutos ?? 90
    const finMinutosTotal = duracionMin + Number(horaInicio.slice(0, 2)) * 60 + Number(horaInicio.slice(3, 5))
    const horaFin = `${String(Math.floor((finMinutosTotal % 1440) / 60)).padStart(2, '0')}:${String(finMinutosTotal % 1440 % 60).padStart(2, '0')}`
    agregar(fecha, {
      fecha,
      horaInicio,
      horaFin,
      equipoId: s.equipo_id,
      equipoNombre: s.equipo_nombre,
      pabellonId: s.pabellon_id,
      pabellonNombre: s.pabellon_nombre,
      pabellonDireccion: s.pabellon_direccion,
      canchaNombre: s.cancha_nombre,
      esPuntual: true,
      eventoId: s.evento_id,
      horarioPlanificadoId: null,
      respuestaActual: null,
      cancelado: s.estado === 'cancelada',
    })
  }

  const partidosPorFecha = new Map<string, CandidatoPartido[]>()
  for (const p of partidosFilas) {
    const fecha = fechaHoyEnZonaClub(new Date(p.fecha_hora)).fechaISO
    if (!diasDeLaSemana.includes(fecha)) continue
    const lista = partidosPorFecha.get(fecha) ?? []
    lista.push({
      id: p.id,
      eventoId: p.evento_id,
      rival: p.rival,
      esLocal: p.es_local,
      fechaHora: p.fecha_hora,
      duracionMinutos: p.duracion_minutos,
      estado: p.estado,
      equipoNombre: p.equipo_nombre,
      tipoLiga: p.tipo_liga,
      categoria: p.categoria,
      competicionGrupo: p.competicion_grupo,
      tipoCompeticion: p.tipo_competicion,
      jornada: p.jornada,
      lugar: p.lugar,
      direccion: p.direccion,
      pabellonNombre: p.es_local ? p.pabellon_nombre : null,
      pabellonDireccion: p.es_local ? p.pabellon_direccion : null,
      canchaNombre: p.es_local ? p.cancha_nombre : null,
      origen: p.origen,
      clubIdExterno: p.club_id_externo,
      rivalClubIdExterno: p.rival_club_id_externo,
      proveedorCode: p.proveedor_code,
      respuestaActual: null,
      cancelado: p.estado === 'cancelado',
    })
    partidosPorFecha.set(fecha, lista)
  }

  const eventoIdsEntrenamiento = [...entrenamientosPorFecha.values()].flat().map((c) => c.eventoId).filter(Boolean) as string[]
  const eventoIdsPartido = [...partidosPorFecha.values()].flat().map((c) => c.eventoId)
  const respuestasPorEvento = await obtenerRespuestasPorEvento([...eventoIdsEntrenamiento, ...eventoIdsPartido], usuarioId)

  const porHoraInicio = (a: { horaInicio: string }, b: { horaInicio: string }) => a.horaInicio.localeCompare(b.horaInicio)

  const dias: DiaMiSemana[] = diasDeLaSemana.map((fecha) => {
    const entrenamientos = entrenamientosPorFecha.get(fecha) ?? []
    const entrenamientosActivos = entrenamientos.filter((c) => !c.cancelado).sort(porHoraInicio)
    const entrenamientoElegido = entrenamientosActivos[0] ?? [...entrenamientos].sort(porHoraInicio)[0] ?? null
    const entrenamientoEstado: EstadoDiaMiSemana =
      entrenamientosActivos.length > 0 ? 'activo' : entrenamientos.length > 0 ? 'cancelado' : 'ninguno'

    const partidos = partidosPorFecha.get(fecha) ?? []
    const partidosActivos = partidos.filter((c) => !c.cancelado).sort(porHoraInicio2)
    const partidoElegido = partidosActivos[0] ?? [...partidos].sort(porHoraInicio2)[0] ?? null
    const partidoEstado: EstadoDiaMiSemana = partidosActivos.length > 0 ? 'activo' : partidos.length > 0 ? 'cancelado' : 'ninguno'

    return {
      fecha,
      esHoy: fecha === hoy,
      entrenamientoEstado,
      partidoEstado,
      entrenamientoDetalle: entrenamientoElegido
        ? { ...quitarCancelado(entrenamientoElegido), respuestaActual: respuestasPorEvento.get(entrenamientoElegido.eventoId ?? '') ?? null }
        : null,
      partidoDetalle: partidoElegido
        ? { ...quitarCanceladoPartido(partidoElegido), respuestaActual: respuestasPorEvento.get(partidoElegido.eventoId) ?? null }
        : null,
    }
  })

  return { dias }
}

function porHoraInicio2(a: { fechaHora: string }, b: { fechaHora: string }): number {
  return new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime()
}

function quitarCancelado(c: CandidatoEntrenamiento): ProximoEntrenamientoDeportista {
  const { cancelado, ...resto } = c
  return resto
}

function quitarCanceladoPartido(c: CandidatoPartido): ProximoPartidoDeportista {
  const { cancelado, ...resto } = c
  return resto
}

async function obtenerRespuestasPorEvento(
  eventoIds: string[],
  usuarioId?: string
): Promise<Map<string, { estado: 'confirmado' | 'rechazado'; motivo: string | null }>> {
  const idsUnicos = [...new Set(eventoIds)]
  if (idsUnicos.length === 0 || !usuarioId) return new Map()

  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select evento_id, estado, motivo
         from asistencias_evento
        where evento_id = any($1::uuid[]) and deportista_id = $2 and estado <> 'pendiente'`,
      [idsUnicos, usuarioId]
    )
    return new Map(rows.map((r: any) => [r.evento_id, { estado: r.estado, motivo: r.motivo }]))
  }, usuarioId)
}
