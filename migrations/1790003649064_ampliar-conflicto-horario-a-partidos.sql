-- Up Migration

-- Issue #348 (Fase 5 núcleo, análisis #291): comprobar_conflicto_horario()
-- solo miraba "sesiones"/"horarios_planificados" — un partido programado en
-- una cancha era invisible para el chequeo de conflicto de un entrenamiento
-- nuevo, y viceversa. Se añaden 2 ramas más (mismo patrón UNION ALL que las
-- 4 ya existentes), sin tocar el signature ni las 4 ramas originales.
CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL) RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario planificado que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora (bug #10).
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  -- "motivo" distingue de dónde viene cada fila (issue #164): 'cancha'
  -- (colisión con otro equipo en la misma cancha, el caso original) o
  -- 'equipo' (el propio equipo ya entrena a la vez en otra cancha) — lo usa
  -- el cliente para avisar sin bloquear en el caso 'equipo'.
  select s.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  where e.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Horarios planificados vigentes cuya ocurrencia (de ayer, hoy o mañana)
  -- todavía no tiene una sesión generada para esa fecha (se generan de
  -- forma perezosa) — sin esto, ese hueco es invisible para el chequeo de
  -- arriba, que solo mira "sesiones" ya materializadas.
  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5),
    'cancha'::text
  from horarios_planificados h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )

  union all

  -- Issue #164: el propio equipo (p_equipo_id) ya entrena a la vez en OTRA
  -- cancha — se excluye p_cancha_id para no duplicar la fila que ya cubre la
  -- primera rama. Solo se activa si el llamante pasa p_equipo_id.
  select s.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id <> p_cancha_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Mismo caso que la rama anterior pero contra un horario planificado del
  -- propio equipo en otra cancha cuya ocurrencia de hoy aún no se ha generado.
  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5),
    'equipo'::text
  from horarios_planificados h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where p_equipo_id is not null
    and h.equipo_id = p_equipo_id
    and h.cancha_id <> p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )

  union all

  -- Issue #348: un partido programado en esta cancha también ocupa el hueco
  -- — mismo criterio que la 1ª rama, pero contra "partidos". Un partido de
  -- visitante (es_local = false) no tiene eventos.cancha_id, así que
  -- e.cancha_id = p_cancha_id ya lo excluye sin comprobar es_local aparte.
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where e.cancha_id = p_cancha_id
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Issue #348: el propio equipo (p_equipo_id) ya tiene un partido a la vez
  -- en otro sitio — a diferencia de la rama 'equipo' de sesiones, aquí SÍ
  -- puede haber e.cancha_id nulo (partido de visitante) y sigue siendo un
  -- conflicto real para el equipo, así que se usa "is distinct from" en vez
  -- de "<>" (que con NULL no compara como true).
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id is distinct from p_cancha_id
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90));
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL) RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  select s.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  where e.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5),
    'cancha'::text
  from horarios_planificados h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )

  union all

  select s.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id <> p_cancha_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5),
    'equipo'::text
  from horarios_planificados h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where p_equipo_id is not null
    and h.equipo_id = p_equipo_id
    and h.cancha_id <> p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    );
$$;
