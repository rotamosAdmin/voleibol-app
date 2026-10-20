import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerEventosSemanaEquipos } from '@/lib/calendario/obtenerEventosSemanaEquipos'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { fechaHoyEnZonaClub, horaAhoraEnZonaClub } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { UUID } from './obtenerMisEquiposEntrenador'
import { esConvocableEnPartido } from './convocablesOtrosEquipos'

export type DeportistaConvocatoria = {
  personaId: string
  nombre: string
  /** Marcada en la lista: convocada, o — si aún no hay convocatoria — ya ha confirmado asistencia. */
  convocada: boolean
  /** Respuesta de asistencia actual, si ha respondido. */
  respuesta: 'confirmado' | 'rechazado' | null
}

/** Deportista de otro equipo del club, convocable puntualmente al partido (feature #630). */
export type DeportistaOtroEquipo = DeportistaConvocatoria & {
  /** Su equipo con alta activa en la temporada del partido — `null` si ya no tiene ninguno. */
  equipoNombre: string | null
  categoria: string | null
  /** Su equipo habitual tiene un partido o entrenamiento que se solapa con este (aviso, no bloquea). */
  solape: 'partido' | 'entrenamiento' | null
}

export type ConvocatoriaPartido = {
  /** `true` si el entrenador ya la generó (`partidos.convocatoria_generada_en`). */
  generada: boolean
  /** Plantilla activa del equipo del partido. */
  deportistas: DeportistaConvocatoria[]
  /** Deportistas de otros equipos ya convocadas (feature #630) — salen aunque no se busquen otros equipos, para no perderlas al editar. */
  otrosEquipos: DeportistaOtroEquipo[]
}

export type ResultadoGuardarConvocatoria = { ok: true } | { ok: false; error: string }

const ESTADOS_NO_CONVOCABLES = ['cancelado', 'finalizado']

/**
 * Convocatoria de un partido para el detalle de "Próximos partidos" del
 * dashboard de Entrenador (feature #546): el roster activo del equipo con
 * la casilla de cada deportista. Si todavía no hay convocatoria, salen
 * marcadas las que ya confirmaron asistencia (decisión de la issue: el
 * entrenador puede desconvocarlas y se asume que las avisa él).
 *
 * `null` si el partido no es de un equipo del entrenador (principal o
 * segundo, mismo criterio que `obtenerAsistenciaEventoEntrenador`) — un id
 * mal formado se trata igual, para no hacer fallar el cast a uuid.
 */
export async function obtenerConvocatoriaPartidoEntrenador(usuarioId: string, partidoId: string): Promise<ConvocatoriaPartido | null> {
  if (!UUID.test(partidoId)) return null

  return conTransaccion(async (client) => {
    const partido = await partidoDelEntrenador(client, usuarioId, partidoId)
    if (!partido) return null

    const { rows } = await client.query<{
      persona_id: string
      nombre: string
      convocada: boolean
      respuesta: 'confirmado' | 'rechazado' | 'pendiente' | null
    }>(
      `select ed.persona_id, pe.nombre, a.estado as respuesta,
              exists (select 1 from convocatorias_partido cp
                       where cp.partido_id = $2 and cp.deportista_id = ed.persona_id) as convocada
         from equipo_deportistas ed
         join personas pe on pe.id = ed.persona_id
         left join asistencias_evento a on a.evento_id = $3 and a.deportista_id = ed.persona_id
        where ed.equipo_id = $1 and ed.fecha_baja is null
        order by pe.nombre`,
      [partido.equipoId, partidoId, partido.eventoId]
    )

    const { rows: externas } = await client.query<{
      persona_id: string
      nombre: string
      respuesta: 'confirmado' | 'rechazado' | 'pendiente' | null
      equipo_nombre: string | null
      categoria: string | null
    }>(
      `select cp.deportista_id as persona_id, pe.nombre, a.estado as respuesta, su.nombre as equipo_nombre, su.categoria
         from convocatorias_partido cp
         join personas pe on pe.id = cp.deportista_id
         left join asistencias_evento a on a.evento_id = $3 and a.deportista_id = cp.deportista_id
         left join lateral (
           select eq.nombre, eq.categoria
             from equipo_deportistas ed
             join equipos eq on eq.id = ed.equipo_id
            where ed.persona_id = cp.deportista_id and ed.fecha_baja is null and eq.temporada_id = $4
            limit 1
         ) su on true
        where cp.partido_id = $2
          and not exists (select 1 from equipo_deportistas ep
                           where ep.equipo_id = $1 and ep.persona_id = cp.deportista_id and ep.fecha_baja is null)
        order by pe.nombre`,
      [partido.equipoId, partidoId, partido.eventoId, partido.temporadaId]
    )

    return {
      generada: partido.generada,
      otrosEquipos: externas.map((r) => ({
        personaId: r.persona_id,
        nombre: r.nombre,
        convocada: true,
        respuesta: r.respuesta === 'confirmado' || r.respuesta === 'rechazado' ? r.respuesta : null,
        equipoNombre: r.equipo_nombre,
        categoria: r.categoria,
        solape: null,
      })),
      deportistas: rows.map((r) => {
        const respuesta = r.respuesta === 'confirmado' || r.respuesta === 'rechazado' ? r.respuesta : null
        return {
          personaId: r.persona_id,
          nombre: r.nombre,
          convocada: partido.generada ? r.convocada : respuesta === 'confirmado',
          respuesta,
        }
      }),
    }
  }, usuarioId)
}

/**
 * Deportistas de otros equipos del club convocables puntualmente a un
 * partido (feature #630): alta activa en un equipo de la misma temporada que
 * cumple `esConvocableEnPartido`, con su equipo, categoría, si ya está
 * convocada y si su equipo habitual tiene algo a la misma hora (solo aviso).
 *
 * `null` con el mismo criterio que `obtenerConvocatoriaPartidoEntrenador`.
 */
export async function obtenerConvocablesOtrosEquipos(usuarioId: string, partidoId: string): Promise<DeportistaOtroEquipo[] | null> {
  if (!UUID.test(partidoId)) return null

  const datos = await conTransaccion(async (client) => {
    const partido = await partidoDelEntrenador(client, usuarioId, partidoId)
    if (!partido) return null

    const candidatas = await convocablesDelPartido(client, partido)
    const { rows: estado } = await client.query<{ persona_id: string; convocada: boolean; respuesta: string | null }>(
      `select x.persona_id,
              exists (select 1 from convocatorias_partido cp where cp.partido_id = $2 and cp.deportista_id = x.persona_id) as convocada,
              (select a.estado from asistencias_evento a where a.evento_id = $3 and a.deportista_id = x.persona_id) as respuesta
         from unnest($1::uuid[]) as x(persona_id)`,
      [candidatas.map((c) => c.personaId), partidoId, partido.eventoId]
    )
    const equipoIds = [...new Set(candidatas.map((c) => c.equipoId))]
    const { rows: conPartido } = await client.query<{ equipo_id: string }>(
      `select distinct e.equipo_id
         from partidos p
         join eventos e on e.id = p.evento_id
        where e.equipo_id = any($1::uuid[]) and p.id <> $2 and p.estado <> 'cancelado'
          and e.fecha_hora < $3::timestamptz + make_interval(mins => $4)
          and e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, $5)) > $3::timestamptz`,
      [equipoIds, partidoId, partido.fechaHora, partido.duracionMinutos, DURACION_PARTIDO_MINUTOS_POR_DEFECTO]
    )
    return { partido, candidatas, estado, equipoIds, equiposConPartido: new Set(conPartido.map((r) => r.equipo_id)) }
  }, usuarioId)
  if (!datos) return null

  const equiposConEntrenamiento = await equiposConEntrenamientoSolapado(datos.equipoIds, datos.partido, usuarioId)
  const estadoPorPersona = new Map(datos.estado.map((r) => [r.persona_id, r]))

  return datos.candidatas.map((c) => {
    const estado = estadoPorPersona.get(c.personaId)
    const respuesta = estado?.respuesta === 'confirmado' || estado?.respuesta === 'rechazado' ? estado.respuesta : null
    return {
      personaId: c.personaId,
      nombre: c.nombre,
      convocada: estado?.convocada ?? false,
      respuesta,
      equipoNombre: c.equipoNombre,
      categoria: c.categoria,
      solape: datos.equiposConPartido.has(c.equipoId) ? 'partido' : equiposConEntrenamiento.has(c.equipoId) ? 'entrenamiento' : null,
    }
  })
}

/**
 * Genera o edita la convocatoria de un partido (feature #546). Sustituye la
 * lista completa de convocadas y borra, en la misma transacción, la
 * respuesta de asistencia de quien queda fuera (decisión de la issue: si se
 * la vuelve a convocar, responde de nuevo). No hay forma de anularla: una vez
 * generada, solo se edita.
 *
 * Solo partidos futuros, no cancelados ni finalizados, de un equipo del
 * entrenador; cada `personaIds` debe tener alta activa en ese equipo o ser
 * convocable desde otro equipo (feature #630, `convocablesDelPartido`) —
 * se comprueba aquí, no solo en la interfaz.
 */
export async function guardarConvocatoriaPartido(
  usuarioId: string,
  partidoId: string,
  personaIds: string[]
): Promise<ResultadoGuardarConvocatoria> {
  if (!UUID.test(partidoId) || !personaIds.every((id) => UUID.test(id))) {
    return { ok: false, error: 'Datos de convocatoria no válidos' }
  }
  const convocadas = [...new Set(personaIds)]

  return conTransaccion(async (client) => {
    const partido = await partidoDelEntrenador(client, usuarioId, partidoId)
    if (!partido) return { ok: false as const, error: 'No puedes convocar en este partido' }
    if (ESTADOS_NO_CONVOCABLES.includes(partido.estado) || !partido.futuro) {
      return { ok: false as const, error: 'Solo se puede convocar en un partido próximo' }
    }

    const { rows: delEquipo } = await client.query<{ persona_id: string }>(
      `select persona_id from equipo_deportistas
        where equipo_id = $1 and fecha_baja is null and persona_id = any($2::uuid[])`,
      [partido.equipoId, convocadas]
    )
    const idsDelEquipo = new Set(delEquipo.map((r) => r.persona_id))
    const deFuera = convocadas.filter((id) => !idsDelEquipo.has(id))
    if (deFuera.length > 0) {
      const convocables = new Set((await convocablesDelPartido(client, partido)).map((c) => c.personaId))
      if (!deFuera.every((id) => convocables.has(id))) {
        return { ok: false as const, error: 'Solo se puede convocar a deportistas del equipo o de categorías inferiores convocables' }
      }
    }

    await client.query(
      `update partidos set convocatoria_generada_en = now(), convocatoria_generada_por = $2 where id = $1`,
      [partidoId, usuarioId]
    )
    await client.query(`delete from convocatorias_partido where partido_id = $1`, [partidoId])
    await client.query(
      `insert into convocatorias_partido (partido_id, deportista_id)
       select $1, unnest($2::uuid[])`,
      [partidoId, convocadas]
    )
    await client.query(
      `delete from asistencias_evento
        where evento_id = $1 and deportista_id <> all($2::uuid[])`,
      [partido.eventoId, convocadas]
    )

    return { ok: true as const }
  }, usuarioId)
}

type PartidoConvocatoria = {
  equipoId: string
  eventoId: string
  estado: string
  futuro: boolean
  generada: boolean
  temporadaId: string
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
  fechaHora: string
  duracionMinutos: number
}

async function partidoDelEntrenador(client: PoolClient, usuarioId: string, partidoId: string): Promise<PartidoConvocatoria | null> {
  const { rows } = await client.query<{
    equipo_id: string
    evento_id: string
    estado: string
    futuro: boolean
    generada: boolean
    temporada_id: string
    tipo_liga: string | null
    categoria: string | null
    genero: string | null
    fecha_hora: string
    duracion_minutos: number | null
  }>(
    `select e.equipo_id, p.evento_id, p.estado, e.fecha_hora >= now() as futuro,
            p.convocatoria_generada_en is not null as generada,
            eq.temporada_id, eq.tipo_liga, eq.categoria, eq.genero, e.fecha_hora, e.duracion_minutos
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
      where p.id = $1 and (eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2)`,
    [partidoId, usuarioId]
  )
  const fila = rows[0]
  if (!fila) return null
  return {
    equipoId: fila.equipo_id,
    eventoId: fila.evento_id,
    estado: fila.estado,
    futuro: fila.futuro,
    generada: fila.generada,
    temporadaId: fila.temporada_id,
    tipoLiga: fila.tipo_liga,
    categoria: fila.categoria,
    genero: fila.genero,
    fechaHora: fila.fecha_hora,
    duracionMinutos: fila.duracion_minutos ?? DURACION_PARTIDO_MINUTOS_POR_DEFECTO,
  }
}

type Convocable = { personaId: string; nombre: string; equipoId: string; equipoNombre: string; categoria: string | null }

/**
 * Deportistas de otros equipos que cumplen las reglas de la feature #630:
 * alta activa en un equipo de la misma temporada que el partido (que no es
 * el del partido, ni tienen alta en él) y `esConvocableEnPartido`.
 */
async function convocablesDelPartido(client: PoolClient, partido: PartidoConvocatoria): Promise<Convocable[]> {
  const { rows } = await client.query<{
    persona_id: string
    nombre: string
    equipo_id: string
    equipo_nombre: string
    tipo_liga: string | null
    categoria: string | null
    genero: string | null
  }>(
    `select ed.persona_id, pe.nombre, eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria, eq.genero
       from equipo_deportistas ed
       join equipos eq on eq.id = ed.equipo_id
       join personas pe on pe.id = ed.persona_id
      where ed.fecha_baja is null and pe.fecha_baja is null
        and eq.temporada_id = $1 and eq.id <> $2
        and not exists (select 1 from equipo_deportistas ep
                         where ep.equipo_id = $2 and ep.persona_id = ed.persona_id and ep.fecha_baja is null)
      order by pe.nombre, eq.nombre`,
    [partido.temporadaId, partido.equipoId]
  )

  const vistas = new Set<string>()
  const convocables: Convocable[] = []
  for (const r of rows) {
    if (vistas.has(r.persona_id)) continue
    if (!esConvocableEnPartido(partido, { tipoLiga: r.tipo_liga, categoria: r.categoria, genero: r.genero })) continue
    vistas.add(r.persona_id)
    convocables.push({ personaId: r.persona_id, nombre: r.nombre, equipoId: r.equipo_id, equipoNombre: r.equipo_nombre, categoria: r.categoria })
  }
  return convocables
}

function aMinutos(hora: string): number {
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
}

/**
 * Equipos con un entrenamiento (recurrente o puntual, no cancelado) que se
 * solapa con el partido — reutiliza `obtenerEventosSemanaEquipos`, que ya
 * resuelve los horarios planificados todavía sin materializar (#540).
 */
async function equiposConEntrenamientoSolapado(
  equipoIds: string[],
  partido: PartidoConvocatoria,
  usuarioId: string
): Promise<Set<string>> {
  if (equipoIds.length === 0) return new Set()
  const inicio = new Date(partido.fechaHora)
  const zona = await obtenerZonaClub()
  const fecha = fechaHoyEnZonaClub(zona, inicio).fechaISO
  const inicioMin = aMinutos(horaAhoraEnZonaClub(zona, inicio))
  const finMin = inicioMin + partido.duracionMinutos

  const { entrenamientosPorFecha } = await obtenerEventosSemanaEquipos(equipoIds, lunesDeLaSemana(fecha), usuarioId)
  return new Set(
    (entrenamientosPorFecha.get(fecha) ?? [])
      .filter((e) => !e.cancelado && aMinutos(e.horaInicio) < finMin && aMinutos(e.horaFin) > inicioMin)
      .map((e) => e.equipoId)
  )
}
