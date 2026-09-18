-- Up Migration

-- Fase 3b de la #325 (primer paso): migra a leer de eventos las funciones
-- que solo LEEN cancha_id/fecha_hora/duracion_minutos/equipo_id/
-- horario_planificado_id (sin escribir motivo_cancelacion/conflicto_aviso,
-- ya migrados en la Fase 3a). Las columnas de sesiones siguen existiendo y
-- correctas — este paso no depende de que se borren todavía; es
-- preparación segura antes del contract final (que sí las eliminará).
CREATE OR REPLACE FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_sesion record;
  v_fecha_local date;
begin
  select e.cancha_id, e.fecha_hora, e.duracion_minutos, e.horario_planificado_id
    into v_sesion
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    return false;
  end if;

  v_fecha_local := (v_sesion.fecha_hora at time zone 'Europe/Madrid')::date;

  return exists (
    select 1
    from sesiones s2
    join eventos e2 on e2.id = s2.evento_id
    where e2.cancha_id = v_sesion.cancha_id
      and s2.id <> p_sesion_id
      and s2.estado <> 'cancelada'
      and e2.fecha_hora < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora < e2.fecha_hora + make_interval(mins => coalesce(e2.duracion_minutos, 90))
  ) or exists (
    -- Se comprueban las ocurrencias de ayer, hoy y mañana (relativas a la
    -- fecha local de la sesión): un horario que cruza la medianoche puede
    -- solaparse aunque su día de la semana no coincida con el de la sesión
    -- comprobada (bug #10).
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = v_sesion.cancha_id
      and (v_sesion.horario_planificado_id is null or h.id <> v_sesion.horario_planificado_id)
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        join eventos e3 on e3.id = s3.evento_id
        where e3.horario_planificado_id = h.id
          and s3.estado <> 'cancelada'
          and (e3.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
  );
end;
$$;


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


CREATE OR REPLACE FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid" DEFAULT NULL::"uuid", "p_cancha_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("equipo_id" "uuid", "equipo_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "origen" "text", "dia_semana" integer, "hora_inicio" time without time zone, "sesion_id" "uuid", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  return query
  with canchas_afectadas as (
    select c.id, c.nombre
    from canchas c
    where (p_pabellon_id is not null and c.pabellon_id = p_pabellon_id)
       or (p_cancha_id is not null and c.id = p_cancha_id)
  )
  select eq.id, eq.nombre, ca.id, ca.nombre, 'planificado'::text, h.dia_semana, h.hora_inicio, null::uuid, null::timestamptz
  from horarios_planificados h
  join canchas_afectadas ca on ca.id = h.cancha_id
  join equipos eq on eq.id = h.equipo_id
  where h.vigente_desde <= current_date
    and (h.vigente_hasta is null or h.vigente_hasta >= current_date)

  union all

  select eq.id, eq.nombre, ca.id, ca.nombre, 'puntual'::text, null::integer, null::time, s.id, e.fecha_hora
  from sesiones s
  join eventos e on e.id = s.evento_id
  join canchas_afectadas ca on ca.id = e.cancha_id
  join equipos eq on eq.id = e.equipo_id
  where e.fecha_hora > now()
    and s.estado not in ('cancelada', 'finalizada');
end;
$$;


CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(balones_no_devueltos) from partidos
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;


CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    e.fecha_hora,
    s.estado,
    e.motivo_cancelacion,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    s.entrenador_real_id,
    p.id,
    p.nombre,
    c.id,
    c.nombre,
    e.duracion_minutos
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  join canchas c on c.id = e.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where e.horario_planificado_id is null
    and e.fecha_hora >= p_desde::timestamptz
    and e.fecha_hora < (p_hasta + 1)::timestamptz;
$$;


CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_planificados where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  return query
  select s.id, p.nombre
  from sesiones s
  join eventos e on e.id = s.evento_id
  join usuarios u on u.id = s.entrenador_real_id
  join personas p on p.id = u.persona_id
  where e.horario_planificado_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < e.fecha_hora
    and (e.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean DEFAULT false) RETURNS TABLE("sesion_id" "uuid", "entrenador_anterior_id" "uuid", "entrenador_nuevo_nombre" "text", "equipo_nombre" "text", "pabellon_nombre" "text", "cancha_nombre" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
  v_sesion record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede sincronizar el entrenador de una sesión planificada';
  end if;

  select entrenador_habitual_id into v_entrenador_habitual
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select s.id, s.entrenador_asignado_id, s.entrenador_real_id,
         e.equipo_id, e.cancha_id, e.fecha_hora
    into v_sesion
    from sesiones s
    join eventos e on e.id = s.evento_id
   where e.horario_planificado_id = p_horario_id
     and s.estado in ('pendiente', 'en_curso')
     and now() < e.fecha_hora
     and (e.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date;

  if not found then
    return;
  end if;

  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

  if v_sesion.entrenador_real_id is distinct from v_sesion.entrenador_asignado_id
     and v_sesion.entrenador_real_id is distinct from v_entrenador_habitual
     and p_deshacer_reasignacion
  then
    return query
    select
      v_sesion.id,
      v_sesion.entrenador_real_id,
      p.nombre,
      eq.nombre,
      pab.nombre,
      c.nombre,
      v_sesion.fecha_hora
    from usuarios u
    join personas p on p.id = u.persona_id
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where u.id = v_entrenador_habitual;
  end if;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar estas estadísticas';
  end if;

  return query
  with fechas as (
    select generate_series(p_desde, p_hasta, interval '1 day')::date as fecha
  ),
  esperadas as (
    select h.entrenador_habitual_id as entrenador_id, count(distinct f.fecha) as total
    from horarios_planificados h
    join equipos eq on eq.id = h.equipo_id
    join fechas f on extract(dow from f.fecha)::int = h.dia_semana
    where f.fecha >= h.vigente_desde
      and (h.vigente_hasta is null or f.fecha <= h.vigente_hasta)
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
    group by h.entrenador_habitual_id
  ),
  sesiones_filtradas as (
    select s.*, e.fecha_hora as evento_fecha_hora
    from sesiones s
    join eventos e on e.id = s.evento_id
    join equipos eq on eq.id = e.equipo_id
    where e.fecha_hora::date between p_desde and p_hasta
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
  ),
  registradas as (
    select entrenador_asignado_id as entrenador_id, count(distinct sesiones_filtradas.evento_fecha_hora::date) as total
    from sesiones_filtradas
    group by entrenador_asignado_id
  ),
  perdidos as (
    select entrenador_real_id as entrenador_id, sum(sesiones_filtradas.balones_perdidos) as total
    from sesiones_filtradas
    group by entrenador_real_id
  ),
  reasigna as (
    select entrenador_asignado_id as entrenador_id, count(*) as total
    from sesiones_filtradas
    where entrenador_real_id is distinct from entrenador_asignado_id
    group by entrenador_asignado_id
  )
  select
    u.id,
    p.nombre,
    coalesce(esperadas.total, 0),
    coalesce(registradas.total, 0),
    coalesce(perdidos.total, 0),
    coalesce(reasigna.total, 0)
  from usuarios u
  join personas p on p.id = u.persona_id
  join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
  left join esperadas on esperadas.entrenador_id = u.id
  left join registradas on registradas.entrenador_id = u.id
  left join perdidos on perdidos.entrenador_id = u.id
  left join reasigna on reasigna.entrenador_id = u.id
  order by p.nombre;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select e.equipo_id, s.entrenador_asignado_id, s.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones s
      join eventos e on e.id = s.evento_id
     where s.id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_asignado uuid;
  v_real uuid;
  v_estado text;
  v_equipo_id uuid;
  v_es_segundo boolean;
begin
  select s.entrenador_asignado_id, s.entrenador_real_id, s.estado, e.equipo_id
    into v_asignado, v_real, v_estado, v_equipo_id
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_estado = 'cancelada' then
    raise exception 'No se puede reasignar un entrenamiento cancelado';
  end if;

  select exists (
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = app_current_user_id()
  ) into v_es_segundo;

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  update sesiones
     set entrenador_real_id = p_nuevo_entrenador_id,
         estado = case when v_estado = 'finalizada' then v_estado else 'pendiente' end,
         balones_recibidos_confirmado = case when v_estado = 'finalizada' then balones_recibidos_confirmado else false end
   where id = p_sesion_id;

  if v_real is distinct from p_nuevo_entrenador_id then
    insert into historial_reasignaciones (sesion_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_sesion_id, v_equipo_id, v_real, p_nuevo_entrenador_id, app_current_user_id());
  end if;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  select exists (
    select 1 from sesiones s
    join eventos e on e.id = s.evento_id
    where e.horario_planificado_id = p_horario_id
      and (e.fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_planificado_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_planificado_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_sesion record;
  v_fecha_local date;
begin
  select cancha_id, fecha_hora, duracion_minutos, horario_planificado_id
    into v_sesion
    from sesiones
   where id = p_sesion_id;

  if not found then
    return false;
  end if;

  v_fecha_local := (v_sesion.fecha_hora at time zone 'Europe/Madrid')::date;

  return exists (
    select 1
    from sesiones s2
    where s2.cancha_id = v_sesion.cancha_id
      and s2.id <> p_sesion_id
      and s2.estado <> 'cancelada'
      and s2.fecha_hora < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora < s2.fecha_hora + make_interval(mins => coalesce(s2.duracion_minutos, 90))
  ) or exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = v_sesion.cancha_id
      and (v_sesion.horario_planificado_id is null or h.id <> v_sesion.horario_planificado_id)
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        where s3.horario_planificado_id = h.id
          and s3.estado <> 'cancelada'
          and (s3.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
  );
end;
$$;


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
  select s.id, eq.nombre, to_char(s.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where s.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))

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
      where s2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )

  union all

  select s.id, eq.nombre, to_char(s.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where p_equipo_id is not null
    and s.equipo_id = p_equipo_id
    and s.cancha_id <> p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))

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
      where s2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    );
$$;


CREATE OR REPLACE FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid" DEFAULT NULL::"uuid", "p_cancha_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("equipo_id" "uuid", "equipo_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "origen" "text", "dia_semana" integer, "hora_inicio" time without time zone, "sesion_id" "uuid", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  return query
  with canchas_afectadas as (
    select c.id, c.nombre
    from canchas c
    where (p_pabellon_id is not null and c.pabellon_id = p_pabellon_id)
       or (p_cancha_id is not null and c.id = p_cancha_id)
  )
  select eq.id, eq.nombre, ca.id, ca.nombre, 'planificado'::text, h.dia_semana, h.hora_inicio, null::uuid, null::timestamptz
  from horarios_planificados h
  join canchas_afectadas ca on ca.id = h.cancha_id
  join equipos eq on eq.id = h.equipo_id
  where h.vigente_desde <= current_date
    and (h.vigente_hasta is null or h.vigente_hasta >= current_date)

  union all

  select eq.id, eq.nombre, ca.id, ca.nombre, 'puntual'::text, null::integer, null::time, s.id, s.fecha_hora
  from sesiones s
  join canchas_afectadas ca on ca.id = s.cancha_id
  join equipos eq on eq.id = s.equipo_id
  where s.fecha_hora > now()
    and s.estado not in ('cancelada', 'finalizada');
end;
$$;


CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(balones_perdidos) from sesiones
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(balones_no_devueltos) from partidos
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;


CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    s.fecha_hora,
    s.estado,
    s.motivo_cancelacion,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    s.entrenador_real_id,
    p.id,
    p.nombre,
    c.id,
    c.nombre,
    s.duracion_minutos
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where s.horario_planificado_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$$;


CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_planificados where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  return query
  select s.id, p.nombre
  from sesiones s
  join usuarios u on u.id = s.entrenador_real_id
  join personas p on p.id = u.persona_id
  where s.horario_planificado_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean DEFAULT false) RETURNS TABLE("sesion_id" "uuid", "entrenador_anterior_id" "uuid", "entrenador_nuevo_nombre" "text", "equipo_nombre" "text", "pabellon_nombre" "text", "cancha_nombre" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
  v_sesion record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede sincronizar el entrenador de una sesión planificada';
  end if;

  select entrenador_habitual_id into v_entrenador_habitual
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select s.id, s.entrenador_asignado_id, s.entrenador_real_id,
         s.equipo_id, s.cancha_id, s.fecha_hora
    into v_sesion
    from sesiones s
   where s.horario_planificado_id = p_horario_id
     and s.estado in ('pendiente', 'en_curso')
     and now() < s.fecha_hora
     and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date;

  if not found then
    return;
  end if;

  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

  if v_sesion.entrenador_real_id is distinct from v_sesion.entrenador_asignado_id
     and v_sesion.entrenador_real_id is distinct from v_entrenador_habitual
     and p_deshacer_reasignacion
  then
    return query
    select
      v_sesion.id,
      v_sesion.entrenador_real_id,
      p.nombre,
      eq.nombre,
      pab.nombre,
      c.nombre,
      v_sesion.fecha_hora
    from usuarios u
    join personas p on p.id = u.persona_id
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where u.id = v_entrenador_habitual;
  end if;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar estas estadísticas';
  end if;

  return query
  with fechas as (
    select generate_series(p_desde, p_hasta, interval '1 day')::date as fecha
  ),
  esperadas as (
    select h.entrenador_habitual_id as entrenador_id, count(distinct f.fecha) as total
    from horarios_planificados h
    join equipos eq on eq.id = h.equipo_id
    join fechas f on extract(dow from f.fecha)::int = h.dia_semana
    where f.fecha >= h.vigente_desde
      and (h.vigente_hasta is null or f.fecha <= h.vigente_hasta)
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
    group by h.entrenador_habitual_id
  ),
  sesiones_filtradas as (
    select s.*
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    where s.fecha_hora::date between p_desde and p_hasta
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
  ),
  registradas as (
    select entrenador_asignado_id as entrenador_id, count(distinct sesiones_filtradas.fecha_hora::date) as total
    from sesiones_filtradas
    group by entrenador_asignado_id
  ),
  perdidos as (
    select entrenador_real_id as entrenador_id, sum(sesiones_filtradas.balones_perdidos) as total
    from sesiones_filtradas
    group by entrenador_real_id
  ),
  reasigna as (
    select entrenador_asignado_id as entrenador_id, count(*) as total
    from sesiones_filtradas
    where entrenador_real_id is distinct from entrenador_asignado_id
    group by entrenador_asignado_id
  )
  select
    u.id,
    p.nombre,
    coalesce(esperadas.total, 0),
    coalesce(registradas.total, 0),
    coalesce(perdidos.total, 0),
    coalesce(reasigna.total, 0)
  from usuarios u
  join personas p on p.id = u.persona_id
  join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
  left join esperadas on esperadas.entrenador_id = u.id
  left join registradas on registradas.entrenador_id = u.id
  left join perdidos on perdidos.entrenador_id = u.id
  left join reasigna on reasigna.entrenador_id = u.id
  order by p.nombre;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select equipo_id, entrenador_asignado_id, entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones
     where id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_asignado uuid;
  v_real uuid;
  v_estado text;
  v_equipo_id uuid;
  v_es_segundo boolean;
begin
  select entrenador_asignado_id, entrenador_real_id, estado, equipo_id
    into v_asignado, v_real, v_estado, v_equipo_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_estado = 'cancelada' then
    raise exception 'No se puede reasignar un entrenamiento cancelado';
  end if;

  select exists (
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = app_current_user_id()
  ) into v_es_segundo;

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  update sesiones
     set entrenador_real_id = p_nuevo_entrenador_id,
         estado = case when v_estado = 'finalizada' then v_estado else 'pendiente' end,
         balones_recibidos_confirmado = case when v_estado = 'finalizada' then balones_recibidos_confirmado else false end
   where id = p_sesion_id;

  if v_real is distinct from p_nuevo_entrenador_id then
    insert into historial_reasignaciones (sesion_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_sesion_id, v_equipo_id, v_real, p_nuevo_entrenador_id, app_current_user_id());
  end if;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  select exists (
    select 1 from sesiones
    where horario_planificado_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_planificado_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_planificado_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$$;
