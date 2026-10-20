-- Up Migration

-- Feature #720: zona horaria configurable del club (Ajustes › General).
-- `clubes.zona_horaria` (IANA) sustituye a 'Europe/Madrid' fijo en todas las
-- funciones. Los eventos ya creados conservan su instante (`timestamptz`); los
-- horarios planificados guardan hora de pared y sus ocurrencias futuras se
-- materializan en la zona vigente.

-- La zona tiene que existir en Postgres (`pg_timezone_names`); la app comprueba
-- además que la entienda `Intl` antes de guardarla.
CREATE OR REPLACE FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'pg_catalog'
    AS $$
  select exists (select 1 from pg_timezone_names where name = p_zona)
$$;

ALTER FUNCTION "public"."es_zona_horaria_valida"("text") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."es_zona_horaria_valida"("text") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."es_zona_horaria_valida"("text") TO "service_role";
GRANT ALL ON FUNCTION "public"."es_zona_horaria_valida"("text") TO "app_voleibol";

ALTER TABLE "public"."clubes"
    ADD COLUMN "zona_horaria" "text" DEFAULT 'Europe/Madrid'::"text" NOT NULL,
    ADD CONSTRAINT "clubes_zona_horaria_valida" CHECK ("public"."es_zona_horaria_valida"("zona_horaria"));

-- Zona del club para las funciones SQL y para el código que ya tiene una
-- transacción abierta (`zonaClubDe`, lib/club.ts). SECURITY DEFINER: la lee
-- cualquier rol de la app sin depender de las políticas de `clubes`.
CREATE OR REPLACE FUNCTION "public"."zona_horaria_club"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce((select zona_horaria from clubes limit 1), 'Europe/Madrid')
$$;

ALTER FUNCTION "public"."zona_horaria_club"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."zona_horaria_club"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."zona_horaria_club"() TO "service_role";
GRANT ALL ON FUNCTION "public"."zona_horaria_club"() TO "app_voleibol";

-- La web pública formatea las fechas en la zona del club (`datos.json`).
CREATE OR REPLACE VIEW "public"."web_publica_club" AS
 SELECT "cl"."id",
    "cl"."nombre",
    "cl"."nombre_corto",
    "cl"."escudo_url",
    "cl"."paleta",
    "t"."id" AS "temporada_id",
    "t"."nombre" AS "temporada_nombre",
    "cl"."patrocinadores_orden_aleatorio",
    "cl"."zona_horaria"
   FROM ("public"."clubes" "cl"
     LEFT JOIN "public"."temporadas" "t" ON ((("t"."club_id" = "cl"."id") AND "t"."activa")));

-- Funciones con la zona fija, copiadas de docs/schema.sql: la zona sale de
-- zona_horaria_club() y los filtros por día pasan a ser rangos sobre
-- `fecha_hora` (pueden usar su índice).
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

  if not (puede_gestionar_deportivo() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede cancelar. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if exists (
    select 1 from horarios_planificados
     where id = p_horario_id
       and ((p_fecha + hora_inicio) at time zone zona_horaria_club())
           + make_interval(mins => coalesce(duracion_minutos, 90)) <= now()
  ) then
    raise exception 'No se puede cancelar un entrenamiento que ya ha terminado';
  end if;

  select exists (
    select 1 from sesiones s
    join eventos e on e.id = s.evento_id
    where e.horario_planificado_id = p_horario_id
      and e.fecha_hora >= (p_fecha::timestamp at time zone zona_horaria_club()) and e.fecha_hora < ((p_fecha + 1)::timestamp at time zone zona_horaria_club())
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
  select sol.sesion_id, eq.nombre, to_char(e.fecha_hora at time zone zona_horaria_club(), 'HH24:MI'), sol.motivo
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
  -- "partidos". Feature #841: ocupa la cancha según evento_ocupa_cancha()
  -- (una cancha, varias o el pabellón completo); un partido de visitante no
  -- tiene cancha ni pabellón propios, así que no la ocupa.
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone zona_horaria_club(), 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Issue #348: el propio equipo (p_equipo_id) ya tiene un partido a la vez
  -- en otro sitio — a diferencia de la rama 'equipo' de sesiones, aquí SÍ
  -- puede no ocupar ninguna cancha (partido de visitante) y sigue siendo un
  -- conflicto real para el equipo; feature #841: lo es cuando no ocupa la
  -- cancha comprobada (si la ocupa, es la misma ocupación, no «otro sitio»).
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone zona_horaria_club(), 'HH24:MI'), 'equipo'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and not evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90));
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not puede_gestionar_deportivo() then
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
    and e.fecha_hora >= (fecha_hoy_club()::timestamp at time zone zona_horaria_club()) and e.fecha_hora < ((fecha_hoy_club() + 1)::timestamp at time zone zona_horaria_club())
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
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
  -- Bugfix #652: SECURITY DEFINER, así que sin esta comprobación cualquier
  -- usuario con sesión (deportista, tutor) creaba sesiones en cualquier
  -- equipo y cancha. Entrenadores (en cualquier equipo, decisión del
  -- análisis #650) y el admin — igual que la Server Action
  -- crearEntrenamientoPuntual().
  if not (
    es_admin() or exists (
      select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id() and pr.rol = 'entrenador'
    )
  ) then
    raise exception 'No tienes permiso para crear entrenamientos puntuales.' using errcode = '42501';
  end if;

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
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').')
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

CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer, "equipo_id" "uuid")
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
    e.duracion_minutos,
    eq.id
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  join canchas c on c.id = e.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where e.horario_planificado_id is null
    and e.fecha_hora >= (p_desde::timestamp at time zone zona_horaria_club())
    and e.fecha_hora < ((p_hasta + 1)::timestamp at time zone zona_horaria_club());
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion, v_entrenador_habitual_id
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

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (puede_gestionar_deportivo() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone zona_horaria_club();

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede deshacer su cancelación. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if v_fecha_hora + make_interval(mins => coalesce(v_duracion, 90)) <= now() then
    raise exception 'No se puede deshacer la cancelación de un entrenamiento que ya ha terminado';
  end if;

  select exists (
    select 1 from comprobar_conflicto_horario(v_cancha_id, v_fecha_hora, coalesce(v_duracion, 90))
  ) into v_hay_conflicto;

  if v_hay_conflicto then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_planificado_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_sesion_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_fusionados" boolean DEFAULT false) RETURNS TABLE("evento_id" "uuid", "sesion_id" "uuid", "horario_planificado_id" "uuid", "motivo" "text", "materializada" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone zona_horaria_club())::date as fecha_local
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
    -- Feature #827: la otra mitad de un entrenamiento compartido (otro equipo,
    -- misma cancha y franja) no es un conflicto, con el mismo criterio que
    -- los fusionados: solo cuando el llamante lo pide (el trigger).
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hc
        where hc.id = p_horario_planificado_id
          and hc.compartido_con_id = e.horario_planificado_id
      )
    )

  union all

  -- cancha, horario planificado vigente cuya ocurrencia de ese día todavía
  -- no tiene una sesión generada (se generan de forma perezosa).
  select null::uuid, null::uuid, h.id, 'cancha'::text, false
  from horarios_planificados h
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and e2.fecha_hora >= (dc.fecha_ocurrencia::timestamp at time zone zona_horaria_club()) and e2.fecha_hora < ((dc.fecha_ocurrencia + 1)::timestamp at time zone zona_horaria_club())
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.compartido_con_id is distinct from p_horario_planificado_id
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
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and e2.fecha_hora >= (dc.fecha_ocurrencia::timestamp at time zone zona_horaria_club()) and e2.fecha_hora < ((dc.fecha_ocurrencia + 1)::timestamp at time zone zona_horaria_club())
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

CREATE OR REPLACE FUNCTION "public"."fecha_hoy_club"() RETURNS "date"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select (now() at time zone zona_horaria_club())::date
$$;

CREATE OR REPLACE FUNCTION "public"."purgar_datos_vencidos"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_hoy date := fecha_hoy_club();
  v_limite_temporadas timestamptz;
  v_resultado jsonb := '{}'::jsonb;
  v_n integer;
  v_suprimidas integer := 0;
  v_no_suprimidas integer := 0;
  v_persona_id uuid;
BEGIN
  IF NOT app_es_sistema() THEN
    RAISE EXCEPTION 'La purga solo la ejecuta un proceso de sistema';
  END IF;

  -- Bloqueo vencido: copia entera fuera; antes, los acuses (3 años).
  DELETE FROM datos_bloqueados_persona WHERE purgar_desde <= v_hoy;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('copias_bloqueadas', v_n);

  UPDATE datos_bloqueados_persona SET datos = datos - 'acuses'
   WHERE purgar_acuses_desde <= v_hoy AND datos ? 'acuses';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses_de_copias', v_n);

  -- Bajas de hace 5 años o más: se suprimen sin copia (el bloqueo ya ha
  -- vencido). Una que no se pueda suprimir (p. ej. único tutor de una
  -- familia con hijos en activo) se salta y se cuenta, sin parar la purga.
  FOR v_persona_id IN
    SELECT id FROM personas
     WHERE suprimida_en IS NULL AND fecha_baja IS NOT NULL
       AND fecha_baja <= (v_hoy - interval '5 years')::date
  LOOP
    BEGIN
      PERFORM suprimir_persona(v_persona_id, false);
      v_suprimidas := v_suprimidas + 1;
    EXCEPTION WHEN raise_exception THEN
      v_no_suprimidas := v_no_suprimidas + 1;
    END;
  END LOOP;
  v_resultado := v_resultado || jsonb_build_object('personas_suprimidas', v_suprimidas, 'personas_no_suprimibles', v_no_suprimidas);

  -- Acuses de personas de baja hace 3 años o más.
  DELETE FROM aceptaciones_textos_legales a
   USING personas p
   WHERE p.fecha_baja IS NOT NULL
     AND p.fecha_baja <= (v_hoy - interval '3 years')::date
     AND (a.en_nombre_de_persona_id = p.id
          OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p.id));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses', v_n);

  DELETE FROM tokens_credencial WHERE coalesce(usado_en, expira_en) < now() - interval '30 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('tokens', v_n);

  DELETE FROM sesiones_autenticacion WHERE expira_en < now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('sesiones', v_n);

  DELETE FROM historial_intentos_acceso_bloqueado WHERE fecha_hora < now() - interval '1 year';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('intentos_acceso_bloqueado', v_n);

  DELETE FROM auditoria_datos_personales WHERE creado_en < now() - interval '3 years';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('auditoria', v_n);

  SELECT max(t.fecha_inicio)::timestamp AT TIME ZONE zona_horaria_club()
    INTO v_limite_temporadas
    FROM temporadas t
   WHERE t.cerrada AND t.club_id = club_unico_id();

  IF v_limite_temporadas IS NOT NULL THEN
    UPDATE asistencias_evento ae SET motivo = NULL
      FROM eventos e
     WHERE e.id = ae.evento_id AND ae.motivo IS NOT NULL AND e.fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('motivos_asistencia', v_n);

    -- Destinatarios y lecturas caen en cascada.
    DELETE FROM mensajes_equipo WHERE publicado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('mensajes', v_n);

    -- Historiales: se conserva qué pasó, no quién.
    UPDATE historial_cancelaciones SET actor_id = NULL
     WHERE fecha_hora < v_limite_temporadas AND actor_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cancelaciones', v_n);

    UPDATE historial_reasignaciones
       SET entrenador_anterior_id = NULL, entrenador_nuevo_id = NULL, reasignado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (entrenador_anterior_id IS NOT NULL OR entrenador_nuevo_id IS NOT NULL OR reasignado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_reasignaciones', v_n);

    UPDATE historial_operaciones_responsable
       SET responsable_anterior_id = NULL, responsable_nuevo_id = NULL, cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (responsable_anterior_id IS NOT NULL OR responsable_nuevo_id IS NOT NULL OR cambiado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_operaciones_responsable', v_n);

    UPDATE historial_balones SET cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas AND cambiado_por IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_balones', v_n);

    -- Operaciones ya resueltas: fuera las personas, se queda el qué.
    UPDATE operaciones
       SET creador_id = NULL, responsable_id = NULL, resuelta_por = NULL, persona_id = NULL
     WHERE estado = 'resuelta' AND fecha_hora < v_limite_temporadas
       AND (creador_id IS NOT NULL OR responsable_id IS NOT NULL OR resuelta_por IS NOT NULL OR persona_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones', v_n);
  END IF;

  RETURN v_resultado;
END
$$;

CREATE OR REPLACE FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_fecha_hora timestamptz;
  v_nombre_entrenador text;
  v_otro uuid;
  v_tiene_abierta boolean;
  v_texto_otro text;
  v_origen_previo text;
begin
  select e.fecha_hora, pe.nombre
    into v_fecha_hora, v_nombre_entrenador
    from partidos p
    join eventos e on e.id = p.evento_id
    left join usuarios u on u.id = coalesce(p.entrenador_real_id, p.entrenador_id)
    left join personas pe on pe.id = u.persona_id
   where p.id = p_partido_id;

  if not found then
    return;
  end if;

  v_otro := partido_en_conflicto_entrenador(p_partido_id);

  select exists (
    select 1 from incidencias
     where partido_id = p_partido_id and tipo = 'conflicto_horario' and estado = 'abierta'
  ) into v_tiene_abierta;

  if v_otro is not null and not v_tiene_abierta and v_fecha_hora >= now() then
    select eq.nombre || ' vs ' || o.rival
           || ' el ' || to_char(eo.fecha_hora at time zone zona_horaria_club(), 'DD/MM/YYYY')
           || ' a las ' || to_char(eo.fecha_hora at time zone zona_horaria_club(), 'HH24:MI')
      into v_texto_otro
      from partidos o
      join eventos eo on eo.id = o.evento_id
      join equipos eq on eq.id = eo.equipo_id
     where o.id = v_otro;

    insert into incidencias (partido_id, tipo, descripcion, reportado_por, estado)
    values (
      p_partido_id,
      'conflicto_horario',
      'El entrenador ' || coalesce(v_nombre_entrenador, '(sin nombre)')
        || ' lleva este partido el ' || to_char(v_fecha_hora at time zone zona_horaria_club(), 'DD/MM/YYYY')
        || ' a las ' || to_char(v_fecha_hora at time zone zona_horaria_club(), 'HH24:MI')
        || ' y tiene otro que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
      app_current_user_id(),
      'abierta'
    );
  elsif v_otro is null and v_tiene_abierta then
    v_origen_previo := current_setting('app.origen_incidencia', true);
    perform set_config('app.origen_incidencia', 'automatico', true);

    update incidencias
       set estado = 'resuelta'
     where partido_id = p_partido_id
       and tipo = 'conflicto_horario'
       and estado = 'abierta';

    perform set_config('app.origen_incidencia', coalesce(v_origen_previo, ''), true);
  end if;
end;
$$;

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

  v_fecha_local := (v_sesion.fecha_hora at time zone zona_horaria_club())::date;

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
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone zona_horaria_club())
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        join eventos e3 on e3.id = s3.evento_id
        where e3.horario_planificado_id = h.id
          and s3.estado <> 'cancelada'
          and e3.fecha_hora >= (dc.fecha_ocurrencia::timestamp at time zone zona_horaria_club()) and e3.fecha_hora < ((dc.fecha_ocurrencia + 1)::timestamp at time zone zona_horaria_club())
      )
  );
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
  if not puede_gestionar_deportivo() then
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
     and e.fecha_hora >= (fecha_hoy_club()::timestamp at time zone zona_horaria_club()) and e.fecha_hora < ((fecha_hoy_club() + 1)::timestamp at time zone zona_horaria_club());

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

-- Down Migration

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

  if not (puede_gestionar_deportivo() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede cancelar. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if exists (
    select 1 from horarios_planificados
     where id = p_horario_id
       and ((p_fecha + hora_inicio) at time zone 'Europe/Madrid')
           + make_interval(mins => coalesce(duracion_minutos, 90)) <= now()
  ) then
    raise exception 'No se puede cancelar un entrenamiento que ya ha terminado';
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
  -- "partidos". Feature #841: ocupa la cancha según evento_ocupa_cancha()
  -- (una cancha, varias o el pabellón completo); un partido de visitante no
  -- tiene cancha ni pabellón propios, así que no la ocupa.
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Issue #348: el propio equipo (p_equipo_id) ya tiene un partido a la vez
  -- en otro sitio — a diferencia de la rama 'equipo' de sesiones, aquí SÍ
  -- puede no ocupar ninguna cancha (partido de visitante) y sigue siendo un
  -- conflicto real para el equipo; feature #841: lo es cuando no ocupa la
  -- cancha comprobada (si la ocupa, es la misma ocupación, no «otro sitio»).
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and not evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90));
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not puede_gestionar_deportivo() then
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
  -- Bugfix #652: SECURITY DEFINER, así que sin esta comprobación cualquier
  -- usuario con sesión (deportista, tutor) creaba sesiones en cualquier
  -- equipo y cancha. Entrenadores (en cualquier equipo, decisión del
  -- análisis #650) y el admin — igual que la Server Action
  -- crearEntrenamientoPuntual().
  if not (
    es_admin() or exists (
      select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id() and pr.rol = 'entrenador'
    )
  ) then
    raise exception 'No tienes permiso para crear entrenamientos puntuales.' using errcode = '42501';
  end if;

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

CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer, "equipo_id" "uuid")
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
    e.duracion_minutos,
    eq.id
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  join canchas c on c.id = e.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where e.horario_planificado_id is null
    and e.fecha_hora >= (p_desde::timestamp at time zone 'Europe/Madrid')
    and e.fecha_hora < ((p_hasta + 1)::timestamp at time zone 'Europe/Madrid');
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion, v_entrenador_habitual_id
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

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (puede_gestionar_deportivo() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone 'Europe/Madrid';

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede deshacer su cancelación. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if v_fecha_hora + make_interval(mins => coalesce(v_duracion, 90)) <= now() then
    raise exception 'No se puede deshacer la cancelación de un entrenamiento que ya ha terminado';
  end if;

  select exists (
    select 1 from comprobar_conflicto_horario(v_cancha_id, v_fecha_hora, coalesce(v_duracion, 90))
  ) into v_hay_conflicto;

  if v_hay_conflicto then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_planificado_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_sesion_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_fusionados" boolean DEFAULT false) RETURNS TABLE("evento_id" "uuid", "sesion_id" "uuid", "horario_planificado_id" "uuid", "motivo" "text", "materializada" boolean)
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
    -- Feature #827: la otra mitad de un entrenamiento compartido (otro equipo,
    -- misma cancha y franja) no es un conflicto, con el mismo criterio que
    -- los fusionados: solo cuando el llamante lo pide (el trigger).
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hc
        where hc.id = p_horario_planificado_id
          and hc.compartido_con_id = e.horario_planificado_id
      )
    )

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
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.compartido_con_id is distinct from p_horario_planificado_id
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

CREATE OR REPLACE FUNCTION "public"."fecha_hoy_club"() RETURNS "date"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select (now() at time zone 'Europe/Madrid')::date
$$;

CREATE OR REPLACE FUNCTION "public"."purgar_datos_vencidos"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_hoy date := fecha_hoy_club();
  v_limite_temporadas timestamptz;
  v_resultado jsonb := '{}'::jsonb;
  v_n integer;
  v_suprimidas integer := 0;
  v_no_suprimidas integer := 0;
  v_persona_id uuid;
BEGIN
  IF NOT app_es_sistema() THEN
    RAISE EXCEPTION 'La purga solo la ejecuta un proceso de sistema';
  END IF;

  -- Bloqueo vencido: copia entera fuera; antes, los acuses (3 años).
  DELETE FROM datos_bloqueados_persona WHERE purgar_desde <= v_hoy;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('copias_bloqueadas', v_n);

  UPDATE datos_bloqueados_persona SET datos = datos - 'acuses'
   WHERE purgar_acuses_desde <= v_hoy AND datos ? 'acuses';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses_de_copias', v_n);

  -- Bajas de hace 5 años o más: se suprimen sin copia (el bloqueo ya ha
  -- vencido). Una que no se pueda suprimir (p. ej. único tutor de una
  -- familia con hijos en activo) se salta y se cuenta, sin parar la purga.
  FOR v_persona_id IN
    SELECT id FROM personas
     WHERE suprimida_en IS NULL AND fecha_baja IS NOT NULL
       AND fecha_baja <= (v_hoy - interval '5 years')::date
  LOOP
    BEGIN
      PERFORM suprimir_persona(v_persona_id, false);
      v_suprimidas := v_suprimidas + 1;
    EXCEPTION WHEN raise_exception THEN
      v_no_suprimidas := v_no_suprimidas + 1;
    END;
  END LOOP;
  v_resultado := v_resultado || jsonb_build_object('personas_suprimidas', v_suprimidas, 'personas_no_suprimibles', v_no_suprimidas);

  -- Acuses de personas de baja hace 3 años o más.
  DELETE FROM aceptaciones_textos_legales a
   USING personas p
   WHERE p.fecha_baja IS NOT NULL
     AND p.fecha_baja <= (v_hoy - interval '3 years')::date
     AND (a.en_nombre_de_persona_id = p.id
          OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p.id));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses', v_n);

  DELETE FROM tokens_credencial WHERE coalesce(usado_en, expira_en) < now() - interval '30 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('tokens', v_n);

  DELETE FROM sesiones_autenticacion WHERE expira_en < now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('sesiones', v_n);

  DELETE FROM historial_intentos_acceso_bloqueado WHERE fecha_hora < now() - interval '1 year';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('intentos_acceso_bloqueado', v_n);

  DELETE FROM auditoria_datos_personales WHERE creado_en < now() - interval '3 years';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('auditoria', v_n);

  SELECT max(t.fecha_inicio)::timestamp AT TIME ZONE 'Europe/Madrid'
    INTO v_limite_temporadas
    FROM temporadas t
   WHERE t.cerrada AND t.club_id = club_unico_id();

  IF v_limite_temporadas IS NOT NULL THEN
    UPDATE asistencias_evento ae SET motivo = NULL
      FROM eventos e
     WHERE e.id = ae.evento_id AND ae.motivo IS NOT NULL AND e.fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('motivos_asistencia', v_n);

    -- Destinatarios y lecturas caen en cascada.
    DELETE FROM mensajes_equipo WHERE publicado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('mensajes', v_n);

    -- Historiales: se conserva qué pasó, no quién.
    UPDATE historial_cancelaciones SET actor_id = NULL
     WHERE fecha_hora < v_limite_temporadas AND actor_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cancelaciones', v_n);

    UPDATE historial_reasignaciones
       SET entrenador_anterior_id = NULL, entrenador_nuevo_id = NULL, reasignado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (entrenador_anterior_id IS NOT NULL OR entrenador_nuevo_id IS NOT NULL OR reasignado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_reasignaciones', v_n);

    UPDATE historial_operaciones_responsable
       SET responsable_anterior_id = NULL, responsable_nuevo_id = NULL, cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (responsable_anterior_id IS NOT NULL OR responsable_nuevo_id IS NOT NULL OR cambiado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_operaciones_responsable', v_n);

    UPDATE historial_balones SET cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas AND cambiado_por IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_balones', v_n);

    -- Operaciones ya resueltas: fuera las personas, se queda el qué.
    UPDATE operaciones
       SET creador_id = NULL, responsable_id = NULL, resuelta_por = NULL, persona_id = NULL
     WHERE estado = 'resuelta' AND fecha_hora < v_limite_temporadas
       AND (creador_id IS NOT NULL OR responsable_id IS NOT NULL OR resuelta_por IS NOT NULL OR persona_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones', v_n);
  END IF;

  RETURN v_resultado;
END
$$;

CREATE OR REPLACE FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_fecha_hora timestamptz;
  v_nombre_entrenador text;
  v_otro uuid;
  v_tiene_abierta boolean;
  v_texto_otro text;
  v_origen_previo text;
begin
  select e.fecha_hora, pe.nombre
    into v_fecha_hora, v_nombre_entrenador
    from partidos p
    join eventos e on e.id = p.evento_id
    left join usuarios u on u.id = coalesce(p.entrenador_real_id, p.entrenador_id)
    left join personas pe on pe.id = u.persona_id
   where p.id = p_partido_id;

  if not found then
    return;
  end if;

  v_otro := partido_en_conflicto_entrenador(p_partido_id);

  select exists (
    select 1 from incidencias
     where partido_id = p_partido_id and tipo = 'conflicto_horario' and estado = 'abierta'
  ) into v_tiene_abierta;

  if v_otro is not null and not v_tiene_abierta and v_fecha_hora >= now() then
    select eq.nombre || ' vs ' || o.rival
           || ' el ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY')
           || ' a las ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
      into v_texto_otro
      from partidos o
      join eventos eo on eo.id = o.evento_id
      join equipos eq on eq.id = eo.equipo_id
     where o.id = v_otro;

    insert into incidencias (partido_id, tipo, descripcion, reportado_por, estado)
    values (
      p_partido_id,
      'conflicto_horario',
      'El entrenador ' || coalesce(v_nombre_entrenador, '(sin nombre)')
        || ' lleva este partido el ' || to_char(v_fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY')
        || ' a las ' || to_char(v_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
        || ' y tiene otro que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
      app_current_user_id(),
      'abierta'
    );
  elsif v_otro is null and v_tiene_abierta then
    v_origen_previo := current_setting('app.origen_incidencia', true);
    perform set_config('app.origen_incidencia', 'automatico', true);

    update incidencias
       set estado = 'resuelta'
     where partido_id = p_partido_id
       and tipo = 'conflicto_horario'
       and estado = 'abierta';

    perform set_config('app.origen_incidencia', coalesce(v_origen_previo, ''), true);
  end if;
end;
$$;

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

CREATE OR REPLACE FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean DEFAULT false) RETURNS TABLE("sesion_id" "uuid", "entrenador_anterior_id" "uuid", "entrenador_nuevo_nombre" "text", "equipo_nombre" "text", "pabellon_nombre" "text", "cancha_nombre" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
  v_sesion record;
begin
  if not puede_gestionar_deportivo() then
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

DROP VIEW "public"."web_publica_club";
CREATE OR REPLACE VIEW "public"."web_publica_club" AS
 SELECT "cl"."id",
    "cl"."nombre",
    "cl"."nombre_corto",
    "cl"."escudo_url",
    "cl"."paleta",
    "t"."id" AS "temporada_id",
    "t"."nombre" AS "temporada_nombre",
    "cl"."patrocinadores_orden_aleatorio"
   FROM ("public"."clubes" "cl"
     LEFT JOIN "public"."temporadas" "t" ON ((("t"."club_id" = "cl"."id") AND "t"."activa")));

ALTER VIEW "public"."web_publica_club" OWNER TO "postgres";
GRANT ALL ON TABLE "public"."web_publica_club" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_club" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_club" TO "web_publica";

DROP FUNCTION "public"."zona_horaria_club"();
ALTER TABLE "public"."clubes" DROP CONSTRAINT "clubes_zona_horaria_valida", DROP COLUMN "zona_horaria";
DROP FUNCTION "public"."es_zona_horaria_valida"("text");
