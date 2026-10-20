import type { PoolClient } from 'pg'
import type { ItemChecklist } from './checklist'

// Feature #450: lógica de servidor del cierre del pabellón. Todas las
// funciones corren dentro de la transacción de quien las llama (Server
// Actions de /entrenador y `cerrarSesionesVencidas`), que es quien decide
// los permisos.

export type ReferenciaCierre = { pabellonId: string; fecha: string }

// El día de un evento es el de la zona del club, no el de UTC (una sesión de
// las 23:30 locales cae en el día siguiente en UTC). Para mostrar el día del
// evento; para filtrar por un día, `EVENTO_DEL_DIA` (rango sobre
// `fecha_hora`, que puede usar su índice).
const FECHA_LOCAL_EVENTO = '(e.fecha_hora at time zone zona_horaria_club())::date'
const EVENTO_DEL_DIA = `e.fecha_hora >= ($2::date::timestamp at time zone zona_horaria_club())
            and e.fecha_hora < (($2::date + 1)::timestamp at time zone zona_horaria_club())`
const PABELLON_DEL_EVENTO = 'coalesce(ca.pabellon_id, e.pabellon_id)'

export async function referenciaDeSesion(client: PoolClient, sesionId: string): Promise<ReferenciaCierre | null> {
  const { rows } = await client.query<{ pabellon_id: string | null; fecha: string }>(
    `select ${PABELLON_DEL_EVENTO} as pabellon_id, ${FECHA_LOCAL_EVENTO}::text as fecha
       from sesiones s
       join eventos e on e.id = s.evento_id
       left join canchas ca on ca.id = e.cancha_id
      where s.id = $1`,
    [sesionId]
  )
  const fila = rows[0]
  return fila?.pabellon_id ? { pabellonId: fila.pabellon_id, fecha: fila.fecha } : null
}

export async function referenciaDePartido(client: PoolClient, partidoId: string): Promise<ReferenciaCierre | null> {
  const { rows } = await client.query<{ pabellon_id: string | null; fecha: string }>(
    `select ${PABELLON_DEL_EVENTO} as pabellon_id, ${FECHA_LOCAL_EVENTO}::text as fecha
       from partidos p
       join eventos e on e.id = p.evento_id
       left join canchas ca on ca.id = e.cancha_id
      where p.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  return fila?.pabellon_id ? { pabellonId: fila.pabellon_id, fecha: fila.fecha } : null
}

export async function itemsChecklistDePabellon(client: PoolClient, pabellonId: string): Promise<ItemChecklist[]> {
  const { rows } = await client.query<{ id: string; texto: string; requiere_foto: boolean; orden: number }>(
    'select id, texto, requiere_foto, orden from pabellon_checklist_items where pabellon_id = $1 order by orden, created_at',
    [pabellonId]
  )
  return rows.map((f) => ({ id: f.id, texto: f.texto, requiereFoto: f.requiere_foto, orden: f.orden }))
}

/**
 * Cuántas actividades del pabellón ese día siguen abiertas, sin contar las
 * que se están cerrando ahora. Un entrenamiento está abierto mientras no
 * esté finalizado ni cancelado; un partido local, mientras el entrenador no
 * lo haya cerrado (`cierre_material_en`) — que la federación lo dé por
 * finalizado es otra cosa. Los cancelados, aplazados y sin fecha confirmada
 * no cuentan.
 *
 * Hoy también cuentan los entrenamientos planificados cuya sesión aún no se
 * ha creado (las sesiones se crean al abrir la app, `asegurarSesionesDeHoy`):
 * si el entrenador de la otra cancha todavía no ha arrancado, el que cierra
 * primero no es el último. De días pasados no se cuentan: ya no se crearán.
 */
export async function actividadesAbiertas(
  client: PoolClient,
  ref: ReferenciaCierre,
  excluir: { sesionIds?: string[]; partidoId?: string | null }
): Promise<number> {
  const { rows } = await client.query<{ total: string }>(
    `select (
        (select count(*)
           from sesiones s
           join eventos e on e.id = s.evento_id
           left join canchas ca on ca.id = e.cancha_id
          where ${PABELLON_DEL_EVENTO} = $1
            and ${EVENTO_DEL_DIA}
            and e.estado <> 'cancelado'
            and s.estado in ('pendiente', 'en_curso')
            and s.id <> all($3::uuid[]))
      + (select count(*)
           from partidos p
           join eventos e on e.id = p.evento_id
           left join canchas ca on ca.id = e.cancha_id
          where ${PABELLON_DEL_EVENTO} = $1
            and ${EVENTO_DEL_DIA}
            and e.estado <> 'cancelado'
            and p.es_local
            and not p.fecha_por_confirmar
            and p.estado in ('confirmado', 'finalizado', 'solicitud_aplazamiento')
            and p.cierre_material_en is null
            and p.id is distinct from $4::uuid)
      + (select count(*)
           from horarios_planificados h
           join canchas ca on ca.id = h.cancha_id
           join equipos eq on eq.id = h.equipo_id
           join temporadas tmp on tmp.id = eq.temporada_id
          where $2::date = fecha_hoy_club()
            and ca.pabellon_id = $1
            and tmp.cerrada = false
            and h.dia_semana = extract(dow from $2::date)::int
            and h.vigente_desde <= $2::date
            and (h.vigente_hasta is null or h.vigente_hasta >= $2::date)
            and not exists (select 1 from horarios_ocurrencias_canceladas oc where oc.horario_planificado_id = h.id and oc.fecha = $2::date)
            and not exists (
              select 1 from eventos e
               where e.horario_planificado_id = h.id
                 and ${EVENTO_DEL_DIA}))
      )::text as total`,
    [ref.pabellonId, ref.fecha, excluir.sesionIds ?? [], excluir.partidoId ?? null]
  )
  return Number(rows[0].total)
}

// `asignadoA` es null si la cuenta se suprimió.
export type EstadoCierreDia = { id: string; estado: 'pendiente' | 'completado'; asignadoA: string | null }

export async function cierreDelDia(client: PoolClient, ref: ReferenciaCierre): Promise<EstadoCierreDia | null> {
  const { rows } = await client.query<{ id: string; estado: 'pendiente' | 'completado'; asignado_a: string | null }>(
    'select id, estado, asignado_a from cierres_pabellon where pabellon_id = $1 and fecha = $2::date',
    [ref.pabellonId, ref.fecha]
  )
  return rows[0] ? { id: rows[0].id, estado: rows[0].estado, asignadoA: rows[0].asignado_a } : null
}

/**
 * ¿Hay que pasar la checklist al cerrar esto? Sí si el pabellón tiene
 * elementos, nadie la ha hecho ni la tiene asignada ese día y no queda otra
 * actividad abierta: quien cierra la última es a quien le toca.
 */
export async function requiereChecklist(
  client: PoolClient,
  ref: ReferenciaCierre,
  excluir: { sesionIds?: string[]; partidoId?: string | null }
): Promise<{ requiere: boolean; items: ItemChecklist[] }> {
  const items = await itemsChecklistDePabellon(client, ref.pabellonId)
  if (items.length === 0) return { requiere: false, items }
  if (await cierreDelDia(client, ref)) return { requiere: false, items }
  if ((await actividadesAbiertas(client, ref, excluir)) > 0) return { requiere: false, items }
  return { requiere: true, items }
}

export type EntrenadorTurno = { id: string; nombre: string }

/**
 * Entrenadores del último turno del pabellón ese día: los que llevan una
 * actividad (no cancelada) que acaba a la hora más tardía, menos quien
 * reasigna. Entre ellos se puede reasignar la checklist.
 */
export async function entrenadoresDelUltimoTurno(
  client: PoolClient,
  ref: ReferenciaCierre,
  excluirUsuarioId: string
): Promise<EntrenadorTurno[]> {
  const { rows } = await client.query<{ id: string; nombre: string }>(
    `with actividades as (
        select coalesce(s.entrenador_real_id, s.entrenador_asignado_id) as usuario_id,
               e.fecha_hora + coalesce(e.duracion_minutos, 0) * interval '1 minute' as fin
          from sesiones s
          join eventos e on e.id = s.evento_id
          left join canchas ca on ca.id = e.cancha_id
         where ${PABELLON_DEL_EVENTO} = $1 and ${EVENTO_DEL_DIA} and e.estado <> 'cancelado' and s.estado <> 'cancelada'
        union all
        select coalesce(p.entrenador_real_id, p.entrenador_id),
               e.fecha_hora + coalesce(e.duracion_minutos, 0) * interval '1 minute'
          from partidos p
          join eventos e on e.id = p.evento_id
          left join canchas ca on ca.id = e.cancha_id
         where ${PABELLON_DEL_EVENTO} = $1 and ${EVENTO_DEL_DIA} and e.estado <> 'cancelado'
           and p.es_local and p.estado in ('confirmado', 'finalizado', 'solicitud_aplazamiento')
      )
      select distinct u.id, pe.nombre
        from actividades a
        join usuarios u on u.id = a.usuario_id
        join personas pe on pe.id = u.persona_id
       where a.fin = (select max(fin) from actividades)
         and u.id <> $3
       order by pe.nombre`,
    [ref.pabellonId, ref.fecha, excluirUsuarioId]
  )
  return rows
}

export type FotoSubida = { itemId: string; ruta: string; subidaEn: Date }

/** Guarda el cierre completo: la fila del día (nueva o la pendiente de quien lo completa) y lo marcado en cada elemento. */
export async function guardarCierreCompletado(
  client: PoolClient,
  ref: ReferenciaCierre,
  usuarioId: string,
  items: ItemChecklist[],
  fotos: Map<string, FotoSubida>
): Promise<string> {
  const existente = await cierreDelDia(client, ref)
  let cierreId: string
  if (existente) {
    cierreId = existente.id
    await client.query(
      `update cierres_pabellon set estado = 'completado', completado_en = now(), completado_por = $2 where id = $1`,
      [cierreId, usuarioId]
    )
  } else {
    const { rows } = await client.query<{ id: string }>(
      `insert into cierres_pabellon (pabellon_id, fecha, asignado_a, estado, completado_en, completado_por)
       values ($1, $2::date, $3, 'completado', now(), $3) returning id`,
      [ref.pabellonId, ref.fecha, usuarioId]
    )
    cierreId = rows[0].id
  }

  for (const item of items) {
    const foto = fotos.get(item.id)
    await client.query(
      `insert into cierres_pabellon_items (cierre_id, item_id, texto, requiere_foto, orden, foto_ruta, foto_en)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [cierreId, item.id, item.texto, item.requiereFoto, item.orden, foto?.ruta ?? null, foto?.subidaEn ?? null]
    )
  }
  return cierreId
}

/** Deja la checklist del día pendiente de `usuarioId` (reasignación o cierre automático). */
export async function asignarCierrePendiente(client: PoolClient, ref: ReferenciaCierre, usuarioId: string): Promise<void> {
  await client.query(
    `insert into cierres_pabellon (pabellon_id, fecha, asignado_a) values ($1, $2::date, $3)
     on conflict (pabellon_id, fecha) do update set asignado_a = excluded.asignado_a
       where cierres_pabellon.estado = 'pendiente'`,
    [ref.pabellonId, ref.fecha, usuarioId]
  )
}

export type CierrePendienteUsuario = { id: string; pabellonNombre: string; fecha: string }

/** Checklists que `usuarioId` tiene pendientes (reasignadas o dejadas por un cierre automático). */
export async function cierresPendientesDeUsuario(client: PoolClient, usuarioId: string): Promise<CierrePendienteUsuario[]> {
  const { rows } = await client.query<{ id: string; pabellon_nombre: string; fecha: string }>(
    `select c.id, p.nombre as pabellon_nombre, c.fecha::text
       from cierres_pabellon c join pabellones p on p.id = c.pabellon_id
      where c.asignado_a = $1 and c.estado = 'pendiente'
      order by c.fecha, p.nombre`,
    [usuarioId]
  )
  return rows.map((f) => ({ id: f.id, pabellonNombre: f.pabellon_nombre, fecha: f.fecha }))
}

export type ItemCierreDia = { id: string; texto: string; requiereFoto: boolean; fotoRuta: string | null; fotoEn: string | null }
export type CierreDia = {
  id: string
  estado: 'pendiente' | 'completado'
  asignadoNombre: string | null
  completadoPorNombre: string | null
  completadoEn: string | null
  items: ItemCierreDia[]
}
export type SesionCerradaAutomaticamente = { sesionId: string; equipo: string; hora: string; entrenador: string | null }
export type DiaCierresPabellon = {
  fecha: string
  cierre: CierreDia | null
  cerradasAutomaticamente: SesionCerradaAutomaticamente[]
}

const DIAS_CIERRES_PABELLON = 60

// pg devuelve los timestamptz como Date; a una Server Action le sirve el texto ISO.
const aISO = (valor: string | Date | null): string | null => (valor ? new Date(valor).toISOString() : null)

/**
 * Cierres de un pabellón, del día más reciente al más antiguo (los últimos
 * 60 días con algo que contar): la checklist de cada día —completada o
 * pendiente— y los entrenamientos que cerró el sistema por olvido (#32). Un
 * día con entrenamientos cerrados automáticamente y sin checklist es un día
 * en que nadie cerró el pabellón.
 */
export async function cierresDePabellon(client: PoolClient, pabellonId: string): Promise<DiaCierresPabellon[]> {
  const { rows: dias } = await client.query<{ fecha: string }>(
    `select fecha::text from (
        select fecha from cierres_pabellon where pabellon_id = $1
        union
        select ${FECHA_LOCAL_EVENTO}
          from historial_cierres_automaticos h
          join sesiones s on s.id = h.sesion_id
          join eventos e on e.id = s.evento_id
          left join canchas ca on ca.id = e.cancha_id
         where ${PABELLON_DEL_EVENTO} = $1
     ) d order by fecha desc limit $2`,
    [pabellonId, DIAS_CIERRES_PABELLON]
  )
  if (dias.length === 0) return []
  const fechas = dias.map((d) => d.fecha)

  const { rows: cierres } = await client.query<{
    id: string
    fecha: string
    estado: 'pendiente' | 'completado'
    asignado_nombre: string | null
    completado_por_nombre: string | null
    completado_en: string | null
  }>(
    `select c.id, c.fecha::text, c.estado, pa.nombre as asignado_nombre, pc.nombre as completado_por_nombre, c.completado_en
       from cierres_pabellon c
       left join usuarios ua on ua.id = c.asignado_a
       left join personas pa on pa.id = ua.persona_id
       left join usuarios uc on uc.id = c.completado_por
       left join personas pc on pc.id = uc.persona_id
      where c.pabellon_id = $1 and c.fecha = any($2::date[])`,
    [pabellonId, fechas]
  )
  const { rows: items } = await client.query<{
    cierre_id: string
    id: string
    texto: string
    requiere_foto: boolean
    foto_ruta: string | null
    foto_en: string | null
  }>(
    `select cierre_id, id, texto, requiere_foto, foto_ruta, foto_en
       from cierres_pabellon_items where cierre_id = any($1::uuid[]) order by orden`,
    [cierres.map((c) => c.id)]
  )
  const { rows: automaticas } = await client.query<{ fecha: string; sesion_id: string; equipo: string; hora: string; entrenador: string | null }>(
    `select ${FECHA_LOCAL_EVENTO}::text as fecha, s.id as sesion_id, eq.nombre as equipo,
            to_char(e.fecha_hora at time zone zona_horaria_club(), 'HH24:MI') as hora, pe.nombre as entrenador
       from historial_cierres_automaticos h
       join sesiones s on s.id = h.sesion_id
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join usuarios u on u.id = coalesce(s.entrenador_real_id, s.entrenador_asignado_id)
       left join personas pe on pe.id = u.persona_id
      where ${PABELLON_DEL_EVENTO} = $1 and ${FECHA_LOCAL_EVENTO} = any($2::date[])
      order by e.fecha_hora`,
    [pabellonId, fechas]
  )

  return fechas.map((fecha) => {
    const c = cierres.find((fila) => fila.fecha === fecha)
    return {
      fecha,
      cierre: c
        ? {
            id: c.id,
            estado: c.estado,
            asignadoNombre: c.asignado_nombre,
            completadoPorNombre: c.completado_por_nombre,
            completadoEn: aISO(c.completado_en),
            items: items
              .filter((i) => i.cierre_id === c.id)
              .map((i) => ({ id: i.id, texto: i.texto, requiereFoto: i.requiere_foto, fotoRuta: i.foto_ruta, fotoEn: aISO(i.foto_en) })),
          }
        : null,
      cerradasAutomaticamente: automaticas
        .filter((a) => a.fecha === fecha)
        .map((a) => ({ sesionId: a.sesion_id, equipo: a.equipo, hora: a.hora, entrenador: a.entrenador })),
    }
  })
}
