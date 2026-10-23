import { conTransaccion } from '@/lib/db/conTransaccion'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { horaEnZona } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'
import { obtenerHorariosYEstadoReal, entradasRecurrentesDelDia, mapaSesionesPorOcurrencia } from './construirSemanaCuadrante'
import type { FilaSesionPuntual, ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { sqlConvocadaEnPartido } from '@/lib/deportista/convocatoria'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

export type EntrenamientoSemana = ProximoEntrenamientoDeportista & { cancelado: boolean }
export type PartidoSemana = ProximoPartidoDeportista & { cancelado: boolean }

export type EventosSemanaEquipos = {
  /** Las 7 fechas (lunes-domingo) a partir de `inicioSemana`. */
  diasDeLaSemana: string[]
  hoy: string
  /** Todos los entrenamientos de cada día (recurrentes y puntuales, activos y cancelados), sin ordenar. */
  entrenamientosPorFecha: Map<string, EntrenamientoSemana[]>
  /** Mismo criterio que `entrenamientosPorFecha`, para los partidos. */
  partidosPorFecha: Map<string, PartidoSemana[]>
  /** Zona del club con la que se han calculado los días y las horas. */
  zona: string
}

/** Fila de la consulta de partidos de la semana (techdebt #697). */
type FilaPartidoSemanaEquipos = {
  id: string
  evento_id: string
  rival: string
  es_local: boolean
  lugar: string | null
  direccion: string | null
  estado: string
  jornada: string | null
  origen: string
  club_id_externo: string | null
  rival_club_id_externo: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipo_nombre: string
  tipo_liga: string | null
  categoria: string | null
  // left joins: nulos sin competición enlazada o sin cancha.
  competicion_grupo: string | null
  tipo_competicion: string | null
  proveedor_code: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
}

/**
 * Entrenamientos y partidos de una semana (lunes-domingo) de un conjunto de
 * equipos, incluidos los ya pasados y los cancelados — núcleo compartido de
 * "Mi semana" de Deportista (`obtenerMiSemanaDeportista`, issue #439) y de
 * Entrenador (`obtenerMiSemanaEntrenador`, issue #533), extraído de la
 * primera para no duplicar sus consultas. Cada llamador decide qué hacer con
 * los eventos de cada día (Deportista elige uno por tipo para su detalle;
 * Entrenador los lista todos). `respuestaActual` sale siempre `null`: la
 * respuesta de asistencia depende de quién mira y la resuelve el llamador.
 *
 * Los entrenamientos se construyen con los mismos helpers que
 * `obtenerProximoEntrenamientoDeportista` (`obtenerHorariosYEstadoReal` +
 * `entradasRecurrentesDelDia` para recurrentes; `sesiones`/`eventos`
 * directo para puntuales) en vez de reutilizar
 * `lib/calendario/obtenerSemanaEntrenamientos.ts`: esa función resuelve los
 * puntuales con la RPC `cuadrante_entrenamientos_puntuales()`, que no
 * expone `evento_id` (solo `sesiones.id`) y no permite abrir el modal de
 * detalle de asistencia al pulsar un día.
 *
 * Feature #630: con `convocatoriasPuntuales` ("Mi semana" de Deportista y
 * Familia) se suman los partidos de otros equipos en cuya convocatoria está
 * esa persona — la del usuario, o `personaDeportistaId` si responde un tutor.
 * Los entrenamientos no cambian: la convocatoria puntual es solo de partido.
 */
export async function obtenerEventosSemanaEquipos(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId: string,
  convocatoriasPuntuales?: { personaDeportistaId?: string }
): Promise<EventosSemanaEquipos> {
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))
  const entrenamientosPorFecha = new Map<string, EntrenamientoSemana[]>()
  const partidosPorFecha = new Map<string, PartidoSemana[]>()

  if (equipoIds.length === 0) return { diasDeLaSemana, hoy, entrenamientosPorFecha, partidosPorFecha, zona }

  const finSemana = sumarDias(inicioSemana, 6)
  const inicioVentanaHora = construirFechaHora(zona, inicioSemana, '00:00')
  const finVentanaHora = construirFechaHora(zona, sumarDias(finSemana, 1), '00:00')

  const { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales, partidosFilas } = await conTransaccion(async (client) => {
    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      equipoIds,
      inicioSemana,
      finSemana,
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

    const { rows: partidosFilas } = await client.query<FilaPartidoSemanaEquipos>(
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
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where (e.equipo_id = any($1::uuid[])
              or ($4 and ${sqlConvocadaEnPartido('coalesce($5::uuid, (select persona_id from usuarios where id = $6))')}))
         and e.fecha_hora >= $2 and e.fecha_hora < $3
         and not p.fecha_por_confirmar`,
      [
        equipoIds,
        inicioVentanaHora,
        finVentanaHora,
        Boolean(convocatoriasPuntuales),
        convocatoriasPuntuales?.personaDeportistaId ?? null,
        usuarioId || null,
      ]
    )

    return { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales, partidosFilas }
  }, usuarioId)

  const motivoOcurrenciaPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas, zona)

  const agregar = (fecha: string, c: EntrenamientoSemana) => {
    entrenamientosPorFecha.set(fecha, [...(entrenamientosPorFecha.get(fecha) ?? []), c])
  }

  for (const fecha of diasDeLaSemana) {
    for (const e of entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId: new Map(),
    })) {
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
    const fecha = fechaHoyEnZonaClub(zona, new Date(s.fecha_hora)).fechaISO
    if (!diasDeLaSemana.includes(fecha)) continue
    const horaInicio = horaEnZona(s.fecha_hora, zona)
    const duracionMin = s.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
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

  for (const p of partidosFilas) {
    const fecha = fechaHoyEnZonaClub(zona, new Date(p.fecha_hora)).fechaISO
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
      convocatoria: null,
      cancelado: p.estado === 'cancelado',
    })
    partidosPorFecha.set(fecha, lista)
  }

  return { diasDeLaSemana, hoy, entrenamientosPorFecha, partidosPorFecha, zona }
}
