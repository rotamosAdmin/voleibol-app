import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { obtenerHorariosYEstadoReal, entradasRecurrentesDelDia, mapaSesionesPorOcurrencia } from '@/lib/calendario/construirSemanaCuadrante'
import { horaEnZona } from '@/lib/formatoFecha'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

export type ProximoEntrenamientoDeportista = {
  fecha: string
  horaInicio: string
  horaFin: string
  equipoId: string
  equipoNombre: string
  pabellonId: string | null
  pabellonNombre: string | null
  pabellonDireccion: string | null
  canchaNombre: string | null
  esPuntual: boolean
  /**
   * Solo existe si el evento ya está materializado (issue #458): un
   * entrenamiento recurrente futuro no tiene fila en `eventos` hasta que el
   * entrenador visita su Inicio ese mismo día. Sin `eventoId` no hay dónde
   * registrar `asistencias_evento` — la interfaz debe reflejarlo (botones
   * deshabilitados), no simular un guardado que no persiste nada.
   */
  eventoId: string | null
  /**
   * Id del horario_planificado de esta ocurrencia recurrente — `null` para
   * un entrenamiento puntual, que siempre tiene `eventoId` ya (issue #540).
   * Junto con `fecha`, permite materializar la ocurrencia bajo demanda al
   * confirmar asistencia cuando `eventoId` es `null` todavía, en vez de
   * dejar los botones deshabilitados hasta el mismo día.
   */
  horarioPlanificadoId: string | null
  /**
   * Respuesta de asistencia ya guardada por el propio deportista para este
   * evento (issue #437), si la hay — permite precargar el toggle/motivo del
   * modal y mostrar un `StatusBadge` en la tarjeta en vez de partir siempre
   * en blanco. `null` tanto si `eventoId` es `null` como si el deportista
   * nunca ha respondido.
   */
  respuestaActual: { estado: 'confirmado' | 'rechazado'; motivo: string | null } | null
}

/**
 * Fila de un entrenamiento puntual (sesión sin horario planificado) con su
 * equipo y su cancha/pabellón — techdebt #697. También la usa
 * `lib/calendario/obtenerEventosSemanaEquipos.ts`, que lanza la misma
 * consulta. `fecha_hora` llega como texto (`lib/db/pool.ts`).
 */
export type FilaSesionPuntual = {
  id: string
  evento_id: string
  estado: string
  fecha_hora: string
  duracion_minutos: number | null
  equipo_id: string
  equipo_nombre: string
  // left join: nulos si el evento no tuviera cancha.
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
}

const SEMANAS_VENTANA = 6

/**
 * Próximo entrenamiento no cancelado de cualquiera de los equipos del
 * deportista (issue #432, épica #430). Los recurrentes usan los mismos
 * helpers que `lib/calendario/obtenerSemanaEntrenamientos.ts`
 * (`obtenerHorariosYEstadoReal`/`entradasRecurrentesDelDia`) para no
 * duplicar la proyección de `horarios_planificados`; los puntuales se leen
 * directamente de `sesiones`/`eventos` filtrando por `equipo_id` (mismo
 * patrón que `lib/resumen/obtenerAgendaHoy.ts`) en vez de la RPC
 * `cuadrante_entrenamientos_puntuales`, que no devuelve `equipo_id` y no
 * sirve para acotar por equipo.
 *
 * Ventana de búsqueda de 6 semanas: un equipo sin entrenamientos en ese
 * horizonte (pretemporada, parón) simplemente no tiene "próximo
 * entrenamiento" todavía — se devuelve `null`, no se amplía la ventana.
 *
 * Feature #580: `personaDeportistaId` lee la respuesta guardada de esa
 * persona (un hijo, desde la vista Familia) en vez de la del usuario
 * conectado; el llamante ya la ha resuelto con `obtenerHijosFamilia`.
 */
export async function obtenerProximoEntrenamientoDeportista(
  equipoIds: string[],
  usuarioId: string,
  personaDeportistaId?: string
): Promise<ProximoEntrenamientoDeportista | null> {
  if (equipoIds.length === 0) return null

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const finVentana = sumarDias(hoy, SEMANAS_VENTANA * 7)
  const inicioVentanaHora = construirFechaHora(zona, hoy, '00:00')
  const finVentanaHora = construirFechaHora(zona, sumarDias(finVentana, 1), '00:00')

  const { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales } = await conTransaccion(async (client) => {
    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      equipoIds,
      inicioSemana: hoy,
      finSemana: finVentana,
      zona,
    })

    const { rows: puntuales } = await client.query<FilaSesionPuntual>(
      `select
         s.id, s.evento_id, s.estado, e.fecha_hora, e.duracion_minutos,
         eq.id as equipo_id, eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where e.horario_planificado_id is null
         and e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= $2 and e.fecha_hora < $3`,
      [equipoIds, inicioVentanaHora, finVentanaHora]
    )

    return { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales }
  }, usuarioId)

  const motivoOcurrenciaPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas, zona)

  const diasDeLaVentana = Array.from({ length: SEMANAS_VENTANA * 7 }, (_, i) => sumarDias(hoy, i))

  const candidatosRecurrentes = diasDeLaVentana.flatMap((fecha) =>
    entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId: new Map(),
    })
      .filter((e) => !e.cancelada)
      .map((e) => {
        const [horaInicio, horaFin] = e.hora.split('–')
        return {
          fechaHoraISO: construirFechaHora(zona, fecha, horaInicio),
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
        }
      })
  )

  const candidatosPuntuales = puntuales
    .filter((s) => s.estado !== 'cancelada')
    .map((s) => {
      const horaInicio = horaEnZona(s.fecha_hora, zona)
      const duracionMin = s.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
      const finMinutos = duracionMin + Number(horaInicio.slice(0, 2)) * 60 + Number(horaInicio.slice(3, 5))
      const horaFin = `${String(Math.floor((finMinutos % 1440) / 60)).padStart(2, '0')}:${String((finMinutos % 1440) % 60).padStart(2, '0')}`
      return {
        fechaHoraISO: s.fecha_hora,
        fecha: fechaHoyEnZonaClub(zona, new Date(s.fecha_hora)).fechaISO,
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
      }
    })

  const ahora = new Date()
  const proximo = [...candidatosRecurrentes, ...candidatosPuntuales]
    .filter((c) => new Date(c.fechaHoraISO) >= ahora)
    .sort((a, b) => new Date(a.fechaHoraISO).getTime() - new Date(b.fechaHoraISO).getTime())[0]

  if (!proximo) return null

  const respuestaActual = await obtenerRespuestaActual(proximo.eventoId, usuarioId, personaDeportistaId)

  return {
    fecha: proximo.fecha,
    horaInicio: proximo.horaInicio,
    horaFin: proximo.horaFin,
    equipoId: proximo.equipoId,
    equipoNombre: proximo.equipoNombre,
    pabellonId: proximo.pabellonId,
    pabellonNombre: proximo.pabellonNombre,
    pabellonDireccion: proximo.pabellonDireccion,
    canchaNombre: proximo.canchaNombre,
    esPuntual: proximo.esPuntual,
    eventoId: proximo.eventoId,
    horarioPlanificadoId: proximo.horarioPlanificadoId,
    respuestaActual,
  }
}

/**
 * Respuesta ya guardada del propio deportista para el evento ganador (issue
 * #437) — solo se consulta una vez, para el evento que ya se ha elegido
 * como "próximo", no para todos los candidatos descartados.
 */
async function obtenerRespuestaActual(
  eventoId: string | null,
  usuarioId: string,
  personaDeportistaId?: string
): Promise<ProximoEntrenamientoDeportista['respuestaActual']> {
  if (!eventoId || !usuarioId) return null

  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ estado: 'pendiente' | 'confirmado' | 'rechazado'; motivo: string | null }>(
      `select estado, motivo
         from asistencias_evento
        where evento_id = $1 and deportista_id = coalesce($3::uuid, (select persona_id from usuarios where id = $2))`,
      [eventoId, usuarioId, personaDeportistaId ?? null]
    )
    if (rows.length === 0 || rows[0].estado === 'pendiente') return null
    return { estado: rows[0].estado, motivo: rows[0].motivo }
  }, usuarioId)
}
