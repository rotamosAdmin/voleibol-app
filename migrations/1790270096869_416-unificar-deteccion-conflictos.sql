-- Up Migration

-- Issue #416 (techdebt, auditoría técnica #402 · Fase 4): comprobar_conflicto_horario(),
-- el trigger comprobar_conflicto_al_generar_sesion() y crear_entrenamiento_puntual()
-- reimplementaban, cada una por su cuenta, el mismo patrón de detección de
-- solape (misma cancha / mismo equipo entrenando a la vez en otra cancha,
-- contra sesiones ya materializadas y contra horarios_planificados vigentes
-- cuya ocurrencia de hoy aún no se ha generado). Se extrae existe_solape()
-- como la función de bajo nivel compartida que propone la issue.
--
-- Dos diferencias de comportamiento entre las 3 funciones NO se tocan —
-- contrastadas explícitamente issue por issue con el autor, confirmadas
-- intencionales, no un descuido:
--
--  1. Solo el trigger excluye los pares de horarios fusionados (issue #259/
--     #261) entre sí: es generación automática y silenciosa (asegurarSesionesDeHoy,
--     lib/generarSesiones.ts), así que un "conflicto" contra la propia otra
--     mitad del par sería puro ruido repetido cada día. comprobar_conflicto_horario()
--     y crear_entrenamiento_puntual() son avisos interactivos antes de una
--     acción del entrenador — puede no haberse dado cuenta de que ya tiene
--     horario ahí, o puede querer fusionar canchas también para el puntual —
--     así que el aviso se mantiene en ambas. existe_solape() expone esto
--     como el parámetro opcional p_excluir_fusionados (junto con
--     p_horario_planificado_id, el horario propio del evento que se
--     comprueba, necesario para saber con qué está fusionado).
--
--  2. Solo el trigger compara exclusivamente contra sesiones YA
--     materializadas, nunca contra horarios_planificados vigentes sin
--     generar todavía: asegurarSesionesDeHoy() materializa de forma
--     perezosa POR ENTRENADOR VISITANTE (no en un batch diario global), así
--     que cuando dos horarios en conflicto se materializan en momentos
--     distintos, el segundo INSERT siempre encuentra ya al primero — el
--     trigger no necesita comparar contra lo no generado todavía. Las otras
--     dos funciones sí necesitan esa rama porque se invocan ANTES de que
--     exista ninguna sesión materializada (vista previa / alta de un
--     puntual). existe_solape() devuelve siempre las 4 ramas (cancha/equipo
--     × materializada/planificada); cada llamante filtra por "materializada"
--     según le haga falta.
--
-- Cobertura de regresión (contra el comportamiento ANTERIOR a este cambio,
-- ya en main antes de esta migración): tests/rpc/comprobarConflictoHorario.test.ts
-- y tests/rpc/crearEntrenamientoPuntual.test.ts, incluidas las ramas de
-- horario aún sin generar y la no-exclusión de fusionados en ambas
-- funciones — antes de esta migración no estaban cubiertas.

CREATE FUNCTION "public"."existe_solape"(
    "p_cancha_id" "uuid",
    "p_equipo_id" "uuid",
    "p_fecha_hora" timestamp with time zone,
    "p_duracion_minutos" integer,
    "p_horario_planificado_id" "uuid" DEFAULT NULL::"uuid",
    "p_excluir_sesion_id" "uuid" DEFAULT NULL::"uuid",
    "p_excluir_fusionados" boolean DEFAULT false
) RETURNS TABLE("evento_id" "uuid", "sesion_id" "uuid", "horario_planificado_id" "uuid", "motivo" "text", "materializada" boolean)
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
  -- cancha, sesión ya materializada.
  select e.id, s.id, e.horario_planificado_id, 'cancha'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where e.cancha_id = p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- cancha, horario planificado vigente cuya ocurrencia de ese día todavía
  -- no tiene una sesión generada (se generan de forma perezosa).
  select null::uuid, null::uuid, h.id, 'cancha'::text, false
  from horarios_planificados h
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

  -- equipo (issue #164): el propio equipo (p_equipo_id) ya entrena a la vez
  -- en OTRA cancha, sesión ya materializada. p_excluir_fusionados (issue
  -- #259/#261) descarta la otra mitad del propio par fusionado cuando el
  -- llamante lo pide (solo el trigger).
  select e.id, s.id, e.horario_planificado_id, 'equipo'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id <> p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hn
        where hn.id = p_horario_planificado_id
          and hn.fusionado_con_id = e.horario_planificado_id
      )
    )

  union all

  -- Mismo caso que la rama anterior pero contra un horario planificado del
  -- propio equipo en otra cancha cuya ocurrencia de hoy aún no se ha generado.
  select null::uuid, null::uuid, h.id, 'equipo'::text, false
  from horarios_planificados h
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
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.fusionado_con_id is distinct from p_horario_planificado_id
    );
$$;

ALTER FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) OWNER TO "postgres";

-- Función interna: solo la llaman otras funciones SECURITY DEFINER
-- propiedad de "postgres" (que pueden ejecutar sus propias funciones sin
-- necesidad de GRANT explícito), nunca directamente desde la API — mismo
-- criterio que comprobar_conflicto_al_generar_sesion().
REVOKE ALL ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento record;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  if new.estado = 'cancelada' then
    return new;
  end if;

  select e.cancha_id, e.fecha_hora, e.duracion_minutos, e.equipo_id, e.horario_planificado_id
    into v_evento
    from eventos e
   where e.id = new.evento_id;

  -- Antes era el WHEN del propio trigger (new.horario_planificado_id IS NOT
  -- NULL) — ya no puede serlo, esa columna vive en eventos, no en NEW. El
  -- caso puntual (horario_planificado_id null) ya tiene su propio chequeo
  -- inline en crear_entrenamiento_puntual(), así que aquí se descarta.
  if v_evento.horario_planificado_id is null then
    return new;
  end if;

  -- Issue #416: cancha y equipo unificadas en existe_solape() — solo la
  -- rama "materializada" (ver nota de la migración) y con
  -- p_excluir_fusionados para no avisar contra la propia otra mitad de un
  -- par fusionado (issue #164/#259/#261).
  for v_conflicto in
    select evento_id, motivo
    from existe_solape(
      v_evento.cancha_id, v_evento.equipo_id, v_evento.fecha_hora,
      coalesce(v_evento.duracion_minutos, 90),
      p_horario_planificado_id => v_evento.horario_planificado_id,
      p_excluir_sesion_id => new.id,
      p_excluir_fusionados => true
    )
    where materializada
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso,
         case v_conflicto.motivo
           when 'cancha' then 'Otro entrenamiento coincide en horario y cancha con este.'
           else 'Este mismo equipo también entrena a la vez en otra cancha.'
         end)
     where id = v_conflicto.evento_id;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- crear_entrenamiento_puntual(). Las 2 ramas de partidos (issue #348) se
  -- quedan aquí tal cual — existe_solape() solo cubre sesiones/horarios_planificados,
  -- "partidos" es una tabla distinta y ajena a esta techdebt.
  with sol as (
    select * from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos)
  )
  select sol.sesion_id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), sol.motivo
  from sol
  join eventos e on e.id = sol.evento_id
  join equipos eq on eq.id = e.equipo_id
  where sol.materializada

  union all

  select sol.sesion_id, eq.nombre, left(h.hora_inicio::text, 5), sol.motivo
  from sol
  join horarios_planificados h on h.id = sol.horario_planificado_id
  join equipos eq on eq.id = h.equipo_id
  where not sol.materializada

  union all

  -- Issue #348: un partido programado en esta cancha también ocupa el hueco
  -- — mismo criterio que la rama de cancha de existe_solape(), pero contra
  -- "partidos". Un partido de visitante (es_local = false) no tiene
  -- eventos.cancha_id, así que e.cancha_id = p_cancha_id ya lo excluye sin
  -- comprobar es_local aparte.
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

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  insert into eventos (
    tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado
  ) values (
    'entrenamiento', p_equipo_id, p_cancha_id, p_fecha_hora, p_duracion_minutos, 'pendiente'
  )
  returning id into v_nuevo_evento_id;

  insert into sesiones (
    evento_id, entrenador_asignado_id, entrenador_real_id,
    tipo_balon, balones_recibidos, estado
  ) values (
    v_nuevo_evento_id, app_current_user_id(), app_current_user_id(),
    p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- comprobar_conflicto_horario(). Sin p_excluir_fusionados: a diferencia
  -- del trigger, este es un alta interactiva — el entrenador puede no saber
  -- que ya tiene horario ahí, o puede querer fusionar canchas también para
  -- el puntual, así que el aviso se mantiene aunque el conflicto sea contra
  -- la otra mitad de un par fusionado.
  for v_conflicto in
    select evento_id, motivo, materializada
    from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos, p_excluir_sesion_id => v_nueva_sesion_id)
  loop
    v_hay_conflicto := true;

    if v_conflicto.materializada then
      if v_conflicto.motivo = 'cancha' then
        update eventos
           set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
         where id = v_conflicto.evento_id;
      end if;
    end if;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento record;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  if new.estado = 'cancelada' then
    return new;
  end if;

  select e.cancha_id, e.fecha_hora, e.duracion_minutos, e.equipo_id, e.horario_planificado_id
    into v_evento
    from eventos e
   where e.id = new.evento_id;

  if v_evento.horario_planificado_id is null then
    return new;
  end if;

  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_evento.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and e.fecha_hora < v_evento.fecha_hora + make_interval(mins => coalesce(v_evento.duracion_minutos, 90))
      and v_evento.fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.evento_id;
  end loop;

  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.equipo_id = v_evento.equipo_id
      and e.cancha_id <> v_evento.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and e.fecha_hora < v_evento.fecha_hora + make_interval(mins => coalesce(v_evento.duracion_minutos, 90))
      and v_evento.fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
      and not exists (
        select 1
        from horarios_planificados hn
        join horarios_planificados hs on hs.id = e.horario_planificado_id
        where hn.id = v_evento.horario_planificado_id
          and hn.fusionado_con_id = hs.id
      )
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también entrena a la vez en otra cancha.')
     where id = v_conflicto.evento_id;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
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
    )

  union all

  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where e.cancha_id = p_cancha_id
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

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

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into eventos (
    tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado
  ) values (
    'entrenamiento', p_equipo_id, p_cancha_id, p_fecha_hora, p_duracion_minutos, 'pendiente'
  )
  returning id into v_nuevo_evento_id;

  insert into sesiones (
    evento_id, entrenador_asignado_id, entrenador_real_id,
    tipo_balon, balones_recibidos, estado
  ) values (
    v_nuevo_evento_id, app_current_user_id(), app_current_user_id(),
    p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (planificadas ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.evento_id;
  end loop;

  -- Conflicto con horarios planificados vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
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
  ) then
    v_hay_conflicto := true;
  end if;

  -- Issue #164: el propio equipo ya entrena a la vez en OTRA cancha —
  -- mismo par de comprobaciones de arriba (sesiones + horarios planificados
  -- no generados todavía), pero filtrando por equipo_id en vez de cancha_id.
  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.equipo_id = p_equipo_id
      and e.cancha_id <> p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
     where id = v_conflicto.evento_id;
  end loop;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.equipo_id = p_equipo_id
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
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

DROP FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean);
