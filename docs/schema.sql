


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."aceptaciones_textos_legales_inmutable"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  raise exception 'aceptaciones_textos_legales es inmutable: un acuse registrado no se modifica';
end;
$$;


ALTER FUNCTION "public"."aceptaciones_textos_legales_inmutable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_asignado uuid;
  v_real uuid;
begin
  select entrenador_asignado_id, entrenador_real_id
    into v_asignado, v_real
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if not (puede_gestionar_deportivo() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false)) then
    raise exception 'No tienes permiso sobre esta sesión';
  end if;

  perform set_config('app.origen_cambio', 'automatico', true);

  update sesiones
     set balones_recibidos = p_valor
   where id = p_sesion_id;
end;
$$;


ALTER FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_persona_id uuid := app_persona_id();
begin
  if v_persona_id is null then
    return false;
  end if;
  if nullif(btrim(p_nombre_pila), '') is null or nullif(btrim(p_primer_apellido), '') is null then
    raise exception 'El nombre y el primer apellido son obligatorios';
  end if;

  update personas
     set nombre_pila = p_nombre_pila,
         primer_apellido = p_primer_apellido,
         segundo_apellido = nullif(btrim(p_segundo_apellido), '')
   where id = v_persona_id
     and (nombre_pila, primer_apellido, coalesce(segundo_apellido, ''))
         is distinct from (p_nombre_pila, p_primer_apellido, coalesce(nullif(btrim(p_segundo_apellido), ''), ''));

  return exists (select 1 from personas where id = v_persona_id);
end;
$$;


ALTER FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'DELETE' then
    perform recalcular_conflictos_partidos_entrenador(coalesce(old.entrenador_real_id, old.entrenador_id));
    return old;
  end if;

  if tg_op = 'UPDATE' then
    perform recalcular_conflictos_partidos_entrenador(coalesce(old.entrenador_real_id, old.entrenador_id));
  end if;

  perform recalcular_conflicto_partido(new.id);
  perform recalcular_conflictos_partidos_entrenador(coalesce(new.entrenador_real_id, new.entrenador_id));
  return new;
end;
$$;


ALTER FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  update partidos p
     set entrenador_id = new.entrenador_principal_id
    from eventos e
   where e.id = p.evento_id
     and e.equipo_id = new.id
     and e.fecha_hora >= now()
     and p.estado not in ('finalizado', 'cancelado')
     and p.entrenador_real_id is null
     and (p.entrenador_id is null or p.entrenador_id = old.entrenador_principal_id);
  return new;
end;
$$;


ALTER FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_partido_id uuid;
  v_responsable uuid;
begin
  select p.id, coalesce(p.entrenador_real_id, p.entrenador_id)
    into v_partido_id, v_responsable
    from partidos p
   where p.evento_id = new.id;

  if found then
    perform recalcular_conflicto_partido(v_partido_id);
    perform recalcular_conflictos_partidos_entrenador(v_responsable);
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."app_club_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select p.club_id
    from usuarios u
    join personas p on p.id = u.persona_id
   where u.id = app_current_user_id()
$$;


ALTER FUNCTION "public"."app_club_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."app_current_user_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$$;


ALTER FUNCTION "public"."app_current_user_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."app_es_sistema"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select coalesce(current_setting('app.contexto', true), '') = 'sistema'
$$;


ALTER FUNCTION "public"."app_es_sistema"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."app_persona_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select u.persona_id from usuarios u where u.id = app_current_user_id()
$$;


ALTER FUNCTION "public"."app_persona_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from liga_partidos lpa
      join liga_arbitros_asignaciones asg on asg.edicion_id = lpa.edicion_id
      join usuarios usr on usr.persona_id = asg.persona_id
     where lpa.id = p_partido_id
       and usr.id = app_current_user_id()
       and ((asg.jornada_id is null and asg.partido_id is null) or asg.jornada_id = lpa.jornada_id or asg.partido_id = lpa.id)
  )
$$;


ALTER FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."asignar_entrenador_principal_partido"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.entrenador_id is null then
    select eq.entrenador_principal_id
      into new.entrenador_id
      from eventos e
      join equipos eq on eq.id = e.equipo_id
     where e.id = new.evento_id;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."asignar_entrenador_principal_partido"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."asignar_username_nominal"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.username IS NULL THEN
    SELECT generar_username_nominal(p.nombre_pila, p.primer_apellido, p.segundo_apellido)
      INTO NEW.username
      FROM personas p WHERE p.id = NEW.persona_id;
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION "public"."asignar_username_nominal"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auditar_datos_personales"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_anterior jsonb;
  v_nuevo jsonb;
  v_fila jsonb;
  v_clave text;
  v_persona_id uuid;
  v_familia_id uuid;
  v_club_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_anterior := to_jsonb(OLD) - 'ultimo_login_en';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_nuevo := to_jsonb(NEW) - 'ultimo_login_en';
  END IF;
  v_fila := coalesce(v_nuevo, v_anterior);

  IF TG_OP = 'UPDATE' THEN
    FOR v_clave IN SELECT jsonb_object_keys(v_nuevo) LOOP
      IF v_anterior->v_clave IS NOT DISTINCT FROM v_nuevo->v_clave THEN
        v_anterior := v_anterior - v_clave;
        v_nuevo := v_nuevo - v_clave;
      END IF;
    END LOOP;
    IF v_nuevo = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'personas' THEN
      v_persona_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'persona_roles' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familias' THEN
      v_familia_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familia_tutores' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    WHEN 'familiares_deportista' THEN
      v_persona_id := (v_fila->>'persona_deportista_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    ELSE
      -- usuarios, datos_federativos_persona
      v_persona_id := (v_fila->>'persona_id')::uuid;
  END CASE;

  IF v_club_id IS NULL AND v_familia_id IS NOT NULL THEN
    SELECT f.club_id INTO v_club_id FROM familias f WHERE f.id = v_familia_id;
  END IF;
  IF v_club_id IS NULL AND v_persona_id IS NOT NULL THEN
    SELECT p.club_id INTO v_club_id FROM personas p WHERE p.id = v_persona_id;
  END IF;
  -- En un borrado en cascada la persona o la familia ya no existe.
  v_club_id := coalesce(v_club_id, app_club_id(), club_unico_id());

  IF v_persona_id IS NOT NULL
     AND v_persona_id::text = coalesce(current_setting('app.supresion_persona_id', true), '') THEN
    SELECT jsonb_object_agg(k, '"[suprimido]"'::jsonb) INTO v_anterior FROM jsonb_object_keys(v_anterior) k;
  END IF;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  VALUES (
    v_club_id,
    app_current_user_id(),
    auditoria_contexto_actual(),
    TG_TABLE_NAME,
    coalesce(v_fila->>'id', v_fila->>'persona_id')::uuid,
    v_persona_id,
    TG_OP,
    auditoria_ocultar_valores(v_anterior),
    auditoria_ocultar_valores(v_nuevo)
  );
  RETURN NULL;
END
$$;


ALTER FUNCTION "public"."auditar_datos_personales"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auditoria_contexto_actual"() RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select case
    when app_current_user_id() is not null then 'usuario'
    when app_es_sistema() then 'sistema'
    else 'directo'
  end
$$;


ALTER FUNCTION "public"."auditoria_contexto_actual"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auditoria_ocultar_valores"("p_valores" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_valores IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_valores ? 'dni' THEN
    p_valores := jsonb_set(p_valores, '{dni}', coalesce(to_jsonb(enmascarar_dni(p_valores->>'dni')), 'null'::jsonb));
  END IF;
  IF p_valores ? 'password_hash' AND p_valores->>'password_hash' IS NOT NULL THEN
    p_valores := jsonb_set(p_valores, '{password_hash}', '"[oculto]"'::jsonb);
  END IF;
  RETURN p_valores;
END
$$;


ALTER FUNCTION "public"."auditoria_ocultar_valores"("p_valores" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select greatest(0,
      balones_disponibles_cancha(e.cancha_id, s.tipo_balon)
      + coalesce(s.balones_perdidos, 0)
      + coalesce((
          select sum(i.balones_faltantes)
          from incidencias i
          join operaciones o on o.id = i.operacion_id
          where o.sesion_id = s.id and i.origen_balones = 'inicio' and o.estado = 'abierta'
        ), 0))
  from sesiones s
  join eventos e on e.id = s.evento_id
  where s.id = p_sesion_id and e.cancha_id is not null;
$$;


ALTER FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    coalesce((
        select b.cantidad
        from canchas_balones b
        where b.cancha_id = c.id and b.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(p.balones_no_devueltos)
        from partidos p
        join eventos e on e.id = p.evento_id
        where e.cancha_id = p_cancha_id and p.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(i.balones_faltantes)
        from incidencias i
        join operaciones o on o.id = i.operacion_id
        where o.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones = 'inicio' and o.estado = 'abierta'
      ), 0)
    + coalesce((
        select sum(i.balones_faltantes)
        from incidencias i
        join operaciones o on o.id = i.operacion_id
        where o.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones in ('fin', 'partido') and o.estado = 'resuelta'
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;


ALTER FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(sum(balones_disponibles_cancha(c.id, p_tipo_balon)), 0)::integer
  from canchas c
  where c.pabellon_id = p_pabellon_id;
$$;


ALTER FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento_id uuid;
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_planificado_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not puede_gestionar_deportivo() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.evento_id, e.cancha_id, e.horario_planificado_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_evento_id, v_cancha_id, v_horario_planificado_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    join equipos eq on eq.id = e.equipo_id
    join canchas c on c.id = e.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_planificado_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario planificado';
  end if;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias): lo lee el trigger
  -- registrar_resolucion_incidencia() para decidir si atribuye
  -- resuelta_por a app_current_user_id() o lo deja en null.
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Mismo formato de contexto que usan admin/incidencias y los emails
  -- (equipo · pabellón cancha (entrenamiento)), capturado ANTES de borrar
  -- la sesión.
  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  -- Si esta sesión tenía su propia incidencia de conflicto abierta, hay que
  -- resolverla ANTES de borrar la sesión: el ON DELETE CASCADE de
  -- operaciones.sesion_id la borraría físicamente en cuanto se borre la
  -- sesión (sin pasar nunca por 'resuelta' ni quedar disponible para el
  -- email de "conflicto resuelto"). Se desvincula de la sesión y se
  -- reasocia a la cancha/pabellón (como una incidencia general) para que
  -- sobreviva al borrado.
  return query
  update operaciones o
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
    from incidencias i
   where i.operacion_id = o.id
     and o.sesion_id = p_sesion_id
     and i.tipo = 'conflicto_horario'
     and o.estado = 'abierta'
  returning o.id;

  -- El resto de incidencias de esta sesión (no relacionadas con conflicto),
  -- su historial de balones y su historial de reasignaciones sí se borran
  -- en cascada (FK ON DELETE CASCADE) junto con la sesión.
  delete from sesiones where id = p_sesion_id;

  -- Issue #325 (Fase 3, contract): la sesión ya no existe, pero el evento
  -- seguía ahí — nada más lo referencia (un puntual no lo comparte con nadie).
  delete from eventos where id = v_evento_id;

  -- Igual que en cancelar_entrenamiento() y borrar_horario_planificado(): si
  -- otra sesión de la misma cancha tenía un aviso de conflicto precisamente
  -- contra esta, ahora puede resolverse.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update operaciones o
         set estado = 'resuelta'
        from incidencias i
       where i.operacion_id = o.id
         and o.sesion_id = v_otra.id
         and i.tipo = 'conflicto_horario'
         and o.estado = 'abierta'
      returning o.id;
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not puede_gestionar_deportivo() then
    raise exception 'Solo un administrador puede borrar horarios planificados';
  end if;

  select cancha_id into v_cancha_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  delete from horarios_planificados where id = p_horario_id;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Las sesiones ya generadas de este horario no se borran (la FK las deja
  -- con eventos.horario_planificado_id = null, ON DELETE SET NULL), pero
  -- cualquier OTRA sesión de la misma cancha que tuviera un aviso de
  -- conflicto puede haberlo tenido precisamente contra este horario. Se
  -- revisan todas y se resuelve la que ya no tenga con qué solaparse.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update operaciones o
         set estado = 'resuelta'
        from incidencias i
       where i.operacion_id = o.id
         and o.sesion_id = v_otra.id
         and i.tipo = 'conflicto_horario'
         and o.estado = 'abierta'
      returning o.id;
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select s.entrenador_real_id, s.entrenador_asignado_id, s.estado, e.equipo_id, e.cancha_id, e.horario_planificado_id, s.evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  -- Puede cancelar quien lleva la sesión ahora mismo, a quien estaba
  -- asignada por horario, o el entrenador principal/secundario del equipo
  -- (aunque ahora mismo no sea quien la lleva) — ver issue #4.
  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (puede_gestionar_deportivo() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede cancelar. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if exists (
    select 1 from eventos
     where id = v_evento_id
       and fecha_hora + make_interval(mins => coalesce(duracion_minutos, 90)) <= now()
  ) then
    raise exception 'No se puede cancelar un entrenamiento que ya ha terminado';
  end if;

  update sesiones
     set estado = 'cancelada'
   where id = p_sesion_id;

  update eventos
     set estado = 'cancelado',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Una sesión cancelada no puede seguir "colisionando" con nada: resuelve
  -- sus propias incidencias de conflicto abiertas (si las tenía, p. ej. si
  -- era ella la que se creó solapada con otra).
  return query
  update operaciones o
     set estado = 'resuelta'
    from incidencias i
   where i.operacion_id = o.id
     and o.sesion_id = p_sesion_id
     and i.tipo = 'conflicto_horario'
     and o.estado = 'abierta'
  returning o.id;

  -- Revisa el resto de sesiones activas de la misma cancha que tenían un
  -- aviso de conflicto: si la que acabamos de cancelar era la única causa,
  -- sesion_sigue_en_conflicto() ya no encontrará nada (ni otra sesión
  -- activa, ni un horario planificado vigente sin materializar) y se
  -- resuelve.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update operaciones o
         set estado = 'resuelta'
        from incidencias i
       where i.operacion_id = o.id
         and o.sesion_id = v_otra.id
         and i.tipo = 'conflicto_horario'
         and o.estado = 'abierta'
      returning o.id;
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") OWNER TO "postgres";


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


ALTER FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.id from canchas c where evento_ocupa_cancha(p_evento_id, c.id);
$$;


ALTER FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."club_unico_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id from clubes limit 1
$$;


ALTER FUNCTION "public"."club_unico_id"() OWNER TO "postgres";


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

    perform crear_incidencia(
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      p_sesion_id => new.id
    );
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() OWNER TO "postgres";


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


ALTER FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") RETURNS TABLE("persona_id" "uuid", "fecha_nacimiento" "date", "telefonos" "text"[])
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select ed.persona_id,
         p.fecha_nacimiento,
         coalesce(array_agg(distinct t.telefono) filter (where t.telefono is not null), '{}')::text[]
    from equipo_deportistas ed
    join personas p on p.id = ed.persona_id
    left join familiares_deportista fd on fd.persona_deportista_id = p.id
    left join familias f on f.id = fd.familia_id and f.activo
    left join familia_tutores ft on ft.familia_id = f.id
    left join personas t on t.id = ft.persona_id and t.fecha_baja is null and btrim(t.telefono) <> ''
   where ed.equipo_id = p_equipo_id
     and ed.fecha_baja is null
     and entrena_equipo(p_equipo_id)
     and exists (
       select 1 from usuarios u
         join persona_roles pr on pr.persona_id = u.persona_id
        where u.id = app_current_user_id() and pr.rol = 'entrenador'
     )
   group by ed.persona_id, p.fecha_nacimiento
$$;


ALTER FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") OWNER TO "postgres";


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

  -- Techdebt #897: una alta puntual a la vez por cancha y por equipo, para
  -- que existe_solape() vea la que se acaba de confirmar (ver la migración).
  perform pg_advisory_xact_lock(hashtext('entrenamiento_puntual_cancha:' || p_cancha_id));
  perform pg_advisory_xact_lock(hashtext('entrenamiento_puntual_equipo:' || p_equipo_id));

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

    perform crear_incidencia(
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      p_sesion_id => v_nueva_sesion_id
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;


ALTER FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid" DEFAULT NULL::"uuid", "p_partido_id" "uuid" DEFAULT NULL::"uuid", "p_pabellon_id" "uuid" DEFAULT NULL::"uuid", "p_cancha_id" "uuid" DEFAULT NULL::"uuid", "p_foto_ruta" "text" DEFAULT NULL::"text", "p_foto_error" "text" DEFAULT NULL::"text", "p_tipo_balon" "text" DEFAULT NULL::"text", "p_balones_faltantes" integer DEFAULT NULL::integer, "p_origen_balones" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_id uuid := gen_random_uuid();
begin
  -- Sin SECURITY DEFINER: desde el código pasa por el RLS de quien la
  -- reporta («Quien puede reportar abre la incidencia» en operaciones y
  -- «Quien puede reportar crea la incidencia» en incidencias). Desde una
  -- función SECURITY DEFINER corre con los permisos de esa función.
  -- La incidencia comparte id con su operación.
  insert into operaciones (
    id, tipo, area_responsable, creador_id, descripcion,
    sesion_id, partido_id, pabellon_id, cancha_id
  ) values (
    v_id, 'incidencia', 'Administración', p_reportado_por, p_descripcion,
    p_sesion_id, p_partido_id, p_pabellon_id, p_cancha_id
  );

  insert into incidencias (
    id, operacion_id, tipo, foto_ruta, foto_error,
    tipo_balon, balones_faltantes, origen_balones
  ) values (
    v_id, v_id, p_tipo, p_foto_ruta, p_foto_error,
    p_tipo_balon, p_balones_faltantes, p_origen_balones
  );

  return v_id;
end;
$$;


ALTER FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") RETURNS TABLE("terminado" boolean, "sets_local" smallint, "sets_visitante" smallint, "puntos_sets" "jsonb", "inicio" "jsonb", "cronologia" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select m.estado = 'terminado', m.sets_local, m.sets_visitante, m.puntos_sets, m.inicio, m.cronologia
    from resultados_marcador(array[p_partido_id]) r
    join marcadores_partido m on p_partido_id in (m.partido_id, m.partido_derbi_id)
   where r.con_cronologia
   order by (m.partido_id = p_partido_id) desc
   limit 1;
$$;


ALTER FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
begin
  select s.entrenador_real_id, s.entrenador_asignado_id, s.estado, e.equipo_id, e.cancha_id, e.horario_planificado_id, s.evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (puede_gestionar_deportivo() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  -- Bugfix #146: un entrenamiento terminado (inicio + duración ya pasados)
  -- se queda en el estado en que estuviera — no se puede deshacer su cancelación. Mientras
  -- está en curso, sí (p. ej. si se va la luz a mitad).
  if exists (
    select 1 from eventos
     where id = v_evento_id
       and fecha_hora + make_interval(mins => coalesce(duracion_minutos, 90)) <= now()
  ) then
    raise exception 'No se puede deshacer la cancelación de un entrenamiento que ya ha terminado';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco: se
  -- reutiliza el mismo chequeo de solapamiento que usa cancelar_entrenamiento()
  -- para resolver conflictos huérfanos — ver issue #4.
  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente'
   where id = p_sesion_id;

  update eventos
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;


ALTER FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") OWNER TO "postgres";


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


ALTER FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enmascarar_dni"("p_dni" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  select case
    when nullif(btrim(p_dni), '') is null then null
    when length(btrim(p_dni)) <= 4 then repeat('•', length(btrim(p_dni)))
    else repeat('•', length(btrim(p_dni)) - 4) || right(btrim(p_dni), 4)
  end
$$;


ALTER FUNCTION "public"."enmascarar_dni"("p_dni" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from equipos e
     where e.id = p_equipo_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;


ALTER FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from eventos ev
      join equipos e on e.id = ev.equipo_id
     where ev.id = p_evento_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;


ALTER FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from partidos p
      join eventos ev on ev.id = p.evento_id
      join equipos e on e.id = ev.equipo_id
     where p.id = p_partido_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;


ALTER FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."entrenadores_activos"() RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select u.id, p.nombre
  from usuarios u
  join personas p on p.id = u.persona_id
  join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
  where u.activo = true
  order by p.nombre;
$$;


ALTER FUNCTION "public"."entrenadores_activos"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (select 1 from equipos e where e.id = p_equipo_id and e.club_id = app_club_id())
$$;


ALTER FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."es_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol = 'admin'
  );
$$;


ALTER FUNCTION "public"."es_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."es_personal_del_club"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = app_current_user_id()
       and pr.rol in ('admin', 'secretaria', 'director_tecnico', 'responsable_material', 'entrenador')
  )
$$;


ALTER FUNCTION "public"."es_personal_del_club"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'pg_catalog'
    AS $$
  select exists (select 1 from pg_timezone_names where name = p_zona)
$$;


ALTER FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not puede_ver_estadisticas() then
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
    select r.cedido_por as entrenador_id, count(*) as total
    from (
      select sf.entrenador_asignado_id as cedido_por
      from sesiones_filtradas sf
      where sf.entrenador_real_id is distinct from sf.entrenador_asignado_id
      union all
      select pa.entrenador_id as cedido_por
      from partidos pa
      join eventos e on e.id = pa.evento_id
      join equipos eq on eq.id = e.equipo_id
      where pa.entrenador_real_id is not null
        and e.fecha_hora::date between p_desde and p_hasta
        and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
    ) r
    group by r.cedido_por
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


ALTER FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") RETURNS TABLE("tiene_contrasena" boolean, "tiene_google" boolean, "tiene_segundo_factor" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.password_hash is not null, c.google_id is not null, c.totp_activado_en is not null
    from usuarios u
    left join credenciales_usuario c on c.usuario_id = u.id
   where u.id = p_usuario_id
     and (
       app_es_sistema()
       or u.id = app_current_user_id()
       or (puede_gestionar_personas() and persona_es_de_mi_club(u.persona_id))
     )
$$;


ALTER FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from eventos e
    where e.id = p_evento_id
      and (
        e.cancha_id = p_cancha_id
        or exists (select 1 from evento_canchas ec where ec.evento_id = e.id and ec.cancha_id = p_cancha_id)
        or (
          e.pabellon_id is not null
          and e.cancha_id is null
          and not exists (select 1 from evento_canchas ec where ec.evento_id = e.id)
          and exists (select 1 from canchas c where c.id = p_cancha_id and c.pabellon_id = e.pabellon_id)
        )
      )
  );
$$;


ALTER FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."familia_es_de_mi_club"("p_familia_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from familias f where f.id = p_familia_id and f.club_id = app_club_id()
  )
$$;


ALTER FUNCTION "public"."familia_es_de_mi_club"("p_familia_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."familia_propia"("p_familia_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from familia_tutores ft
     where ft.familia_id = p_familia_id and ft.persona_id = app_persona_id()
  ) or exists (
    select 1 from familiares_deportista fd
     where fd.familia_id = p_familia_id and fd.persona_deportista_id = app_persona_id()
  )
$$;


ALTER FUNCTION "public"."familia_propia"("p_familia_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fecha_hoy_club"() RETURNS "date"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select (now() at time zone zona_horaria_club())::date
$$;


ALTER FUNCTION "public"."fecha_hoy_club"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select max(t.creado_en)
    from tokens_credencial t
    join usuarios u on u.id = t.usuario_id
   where t.usuario_id = p_usuario_id
     and t.tipo = 'invitacion'
     and puede_gestionar_personas()
     and persona_es_de_mi_club(u.persona_id)
$$;


ALTER FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_persona_id uuid;
BEGIN
  SELECT persona_id INTO v_persona_id FROM usuarios WHERE id = p_usuario_id;
  IF v_persona_id IS NULL THEN
    RETURN false;
  END IF;

  -- El camino de sistema (login, enlaces de recuperación e invitación,
  -- instalador) o quien gestiona personas en su club; una secretaría no toca
  -- las cuentas de quien tiene un rol de dirección (igual que en
  -- `persona_roles`).
  IF NOT (
    app_es_sistema()
    OR (
      puede_gestionar_personas()
      AND persona_es_de_mi_club(v_persona_id)
      AND (
        es_admin()
        OR NOT EXISTS (
          SELECT 1 FROM persona_roles pr
           WHERE pr.persona_id = v_persona_id
             AND pr.rol IN ('admin', 'secretaria', 'director_tecnico', 'responsable_material')
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Sin permiso para fijar la contraseña de esta cuenta' USING ERRCODE = '42501';
  END IF;

  INSERT INTO credenciales_usuario (usuario_id, password_hash)
  VALUES (p_usuario_id, p_password_hash)
  ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash;

  -- `p_debe_cambiar` NULL deja la marca como está.
  UPDATE usuarios SET debe_cambiar_contrasena = coalesce(p_debe_cambiar, debe_cambiar_contrasena) WHERE id = p_usuario_id;
  RETURN true;
END
$$;


ALTER FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fijar_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_argv[0] = 'actualizado_en' then
    if new.actualizado_en is not distinct from old.actualizado_en then
      new.actualizado_en := now();
    end if;
  else
    if new.updated_at is not distinct from old.updated_at then
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."fijar_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generar_username_nominal"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text", "p_usuario_id" "uuid" DEFAULT NULL::"uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_base text := username_nominal_base(p_nombre_pila, p_primer_apellido, p_segundo_apellido);
  v_actual text;
  v_candidato text := v_base;
  v_n int := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('username_nominal:' || v_base));

  IF p_usuario_id IS NOT NULL THEN
    SELECT lower(username) INTO v_actual FROM usuarios WHERE id = p_usuario_id;
    IF v_actual = v_base
       OR (left(v_actual, length(v_base)) = v_base AND substr(v_actual, length(v_base) + 1) ~ '^[0-9]+$') THEN
      RETURN v_actual;
    END IF;
  END IF;

  WHILE EXISTS (SELECT 1 FROM usuarios WHERE lower(username) = v_candidato AND id IS DISTINCT FROM p_usuario_id) LOOP
    v_n := v_n + 1;
    v_candidato := v_base || v_n;
  END LOOP;
  RETURN v_candidato;
END
$_$;


ALTER FUNCTION "public"."generar_username_nominal"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text", "p_usuario_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."incidencias_balones_pabellones"() RETURNS TABLE("id" "uuid", "pabellon_id" "uuid", "cancha_id" "uuid", "tipo_balon" "text", "balones_faltantes" integer, "origen_balones" "text", "estado" "text", "descripcion" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select i.id, o.pabellon_id, o.cancha_id, i.tipo_balon, i.balones_faltantes, i.origen_balones, o.estado,
         o.descripcion, o.fecha_hora
    from incidencias i
    join operaciones o on o.id = i.operacion_id
   where i.origen_balones is not null
     and app_current_user_id() is not null
     and (o.estado = 'abierta' or i.origen_balones in ('fin', 'partido'));
$$;


ALTER FUNCTION "public"."incidencias_balones_pabellones"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select nullif(regexp_replace(
    lower(translate(
      coalesce(pa.nombre, p.lugar, ''),
      'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçý',
      'AAAAAAEEEEIIIIOOOOOUUUUNCYaaaaaaeeeeiiiiooooouuuuncy'
    )),
    '[^a-z0-9]', '', 'g'
  ), '')
  from partidos p
  join eventos e on e.id = p.evento_id
  left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
  where p.id = p_partido_id;
$$;


ALTER FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select u.id, p.nombre
  from usuarios u
  join personas p on p.id = u.persona_id
  where u.id = any(p_ids);
$$;


ALTER FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    AS $$
  select coalesce((select c.pabellon_id from public.canchas c where c.id = p_cancha_id), p_pabellon_id)
$$;


ALTER FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select otro.id
  from partidos p
  join eventos e on e.id = p.evento_id
  join partidos otro
    on otro.id <> p.id
   and coalesce(otro.entrenador_real_id, otro.entrenador_id) = coalesce(p.entrenador_real_id, p.entrenador_id)
   and otro.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
   and not otro.fecha_por_confirmar
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and not p.fecha_por_confirmar
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
    and not coalesce(lugar_partido_normalizado(otro.id) = lugar_partido_normalizado(p.id), false)
  order by eo.fecha_hora
  limit 1;
$$;


ALTER FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."persona_es_de_mi_club"("p_persona_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from personas p where p.id = p_persona_id and p.club_id = app_club_id()
  )
$$;


ALTER FUNCTION "public"."persona_es_de_mi_club"("p_persona_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select p_persona_id = app_persona_id()
      or exists (
        select 1 from familia_tutores ft
          join familiares_deportista fj on fj.familia_id = ft.familia_id
         where ft.persona_id = app_persona_id() and fj.persona_deportista_id = p_persona_id
      )
$$;


ALTER FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from equipo_deportistas ed
     where ed.equipo_id = p_equipo_id and ed.fecha_baja is null and persona_propia_o_a_cargo(ed.persona_id)
  )
$$;


ALTER FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_acceder_operaciones"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = app_current_user_id() and pr.rol in ('admin', 'director_tecnico', 'responsable_material')
  )
$$;


ALTER FUNCTION "public"."puede_acceder_operaciones"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select equipo_es_de_mi_club(p_equipo_id) and (puede_gestionar_deportivo() or puede_gestionar_personas())
$$;


ALTER FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_gestionar_deportivo"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol in ('admin', 'director_tecnico')
  );
$$;


ALTER FUNCTION "public"."puede_gestionar_deportivo"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_gestionar_personas"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol in ('admin', 'secretaria')
  );
$$;


ALTER FUNCTION "public"."puede_gestionar_personas"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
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
    select e.equipo_id, p.entrenador_id, p.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from partidos p
      join eventos e on e.id = p.evento_id
     where p.id = p_partido_id;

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

  -- Incidencia general (bugfix #652): solo el personal del club — los roles
  -- con acceso a Entrenador o a Administración (accederEntrenador /
  -- accederAdmin en lib/auth/permisos.ts). Antes devolvía true a cualquiera,
  -- deportistas y familias incluidos.
  return exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id()
      and pr.rol in ('admin', 'secretaria', 'director_tecnico', 'responsable_material', 'entrenador')
  );
end;
$$;


ALTER FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."puede_ver_estadisticas"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol in ('admin', 'director_tecnico', 'responsable_material')
  );
$$;


ALTER FUNCTION "public"."puede_ver_estadisticas"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purgar_datos_vencidos"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_hoy date := fecha_hoy_club();
  v_limite_fecha date;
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

  SELECT max(t.fecha_inicio)
    INTO v_limite_fecha
    FROM temporadas t
   WHERE t.cerrada AND t.club_id = club_unico_id();
  v_limite_temporadas := v_limite_fecha::timestamp AT TIME ZONE zona_horaria_club();

  -- Alertas automáticas resueltas hace más de 3 meses, sin resumen. Se
  -- quedan las que volverían a saltar al borrarlas, porque cada detector
  -- mira si ya hubo una (abierta o resuelta): la de una invitación que sigue
  -- sin aceptarse y, hasta el plazo de las temporadas, las de un partido.
  DELETE FROM operaciones o
   WHERE o.tipo = 'alerta' AND o.estado = 'resuelta'
     AND coalesce(o.resuelta_en, o.fecha_hora) < now() - interval '3 months'
     AND (o.partido_id IS NULL OR coalesce(o.resuelta_en, o.fecha_hora) < v_limite_temporadas)
     AND NOT EXISTS (
       SELECT 1 FROM usuarios u JOIN personas p ON p.id = u.persona_id
        WHERE u.persona_id = o.persona_id AND u.activo AND u.ultimo_login_en IS NULL AND p.fecha_baja IS NULL
     );
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('alertas', v_n);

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

    -- Operaciones resueltas (salvo alertas): se resumen por temporada y se
    -- borra el detalle; sus incidencias y su historial de responsables caen
    -- en cascada. Una incidencia con la foto aún en Storage espera a la
    -- purga siguiente (las fotos se borran después de esta función).
    WITH borrables AS (
      SELECT o.id, o.tipo, o.area_responsable,
             coalesce(pabellon_efectivo(o.cancha_id, o.pabellon_id), sd.pabellon_id, pd.pabellon_id) AS pabellon_id,
             coalesce(o.cancha_id, sd.cancha_id, pd.cancha_id) AS cancha_id,
             (SELECT t.id FROM temporadas t
               WHERE t.club_id = club_unico_id()
                 AND t.fecha_inicio <= (o.fecha_hora AT TIME ZONE zona_horaria_club())::date
               ORDER BY t.fecha_inicio DESC LIMIT 1) AS temporada_id,
             greatest(extract(epoch FROM coalesce(o.resuelta_en, o.fecha_hora) - o.fecha_hora), 0) AS segundos,
             (SELECT coalesce(sum(i.balones_faltantes), 0) FROM incidencias i WHERE i.operacion_id = o.id) AS balones
        FROM operaciones o
        LEFT JOIN sesiones_detalle sd ON sd.id = o.sesion_id
        LEFT JOIN partidos_detalle pd ON pd.id = o.partido_id
       WHERE o.tipo <> 'alerta' AND o.estado = 'resuelta'
         AND coalesce(o.resuelta_en, o.fecha_hora) < v_limite_temporadas
         AND NOT EXISTS (
           SELECT 1 FROM incidencias i
            WHERE i.operacion_id = o.id AND i.foto_ruta IS NOT NULL
         )
    ), resumen AS (
      INSERT INTO operaciones_resumen_temporada AS r
             (temporada_id, tipo, area_responsable, pabellon_id, cancha_id, resueltas, segundos_resolucion, balones_faltantes)
      SELECT temporada_id, tipo, area_responsable, pabellon_id, cancha_id, count(*), sum(segundos)::bigint, sum(balones)::integer
        FROM borrables
       GROUP BY temporada_id, tipo, area_responsable, pabellon_id, cancha_id
      ON CONFLICT ON CONSTRAINT operaciones_resumen_temporada_clave DO UPDATE
         SET resueltas = r.resueltas + excluded.resueltas,
             segundos_resolucion = r.segundos_resolucion + excluded.segundos_resolucion,
             balones_faltantes = r.balones_faltantes + excluded.balones_faltantes
    )
    DELETE FROM operaciones o USING borrables b WHERE o.id = b.id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones_resumidas', v_n);

    -- Historiales técnicos: nadie los consulta pasado este plazo.
    DELETE FROM historial_balones WHERE fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_balones', v_n);

    DELETE FROM historial_cierres_automaticos WHERE fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cierres_automaticos', v_n);

    DELETE FROM historial_sincronizaciones_competicion WHERE creado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_sincronizaciones', v_n);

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

    -- Lo resuelto que aún queda (alertas que se conservan, incidencias que
    -- esperan a su foto): fuera las personas, se queda el qué.
    UPDATE operaciones
       SET creador_id = NULL, responsable_id = NULL, resuelta_por = NULL, persona_id = NULL
     WHERE estado = 'resuelta' AND fecha_hora < v_limite_temporadas
       AND (creador_id IS NOT NULL OR responsable_id IS NOT NULL OR resuelta_por IS NOT NULL OR persona_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones', v_n);

    UPDATE cierres_pabellon
       SET asignado_a = NULL, completado_por = NULL
     WHERE fecha < v_limite_fecha AND (asignado_a IS NOT NULL OR completado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('cierres_pabellon', v_n);

    -- Liga: el acta y los resultados se conservan; los árbitros y quien
    -- corrigió el acta, no, en las ediciones de las temporadas pasadas.
    UPDATE liga_partidos lp
       SET arbitro_inicia_id = NULL, arbitro_finaliza_id = NULL
      FROM liga_ediciones le JOIN temporadas t ON t.id = le.temporada_id
     WHERE le.id = lp.edicion_id AND t.fecha_inicio < v_limite_fecha
       AND (lp.arbitro_inicia_id IS NOT NULL OR lp.arbitro_finaliza_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_partidos', v_n);

    UPDATE liga_partidos_correcciones c
       SET persona_id = NULL
      FROM liga_partidos lp JOIN liga_ediciones le ON le.id = lp.edicion_id JOIN temporadas t ON t.id = le.temporada_id
     WHERE lp.id = c.partido_id AND t.fecha_inicio < v_limite_fecha AND c.persona_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_correcciones', v_n);

    DELETE FROM liga_arbitros_asignaciones a
     USING liga_ediciones le JOIN temporadas t ON t.id = le.temporada_id
     WHERE le.id = a.edicion_id AND t.fecha_inicio < v_limite_fecha;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_arbitros', v_n);

    -- La copia del acta en el partido del club (`acta_liga`), con la misma
    -- forma y sin los nombres.
    UPDATE partidos p
       SET acta_liga = p.acta_liga || jsonb_build_object(
             'arbitroInicia', NULL,
             'arbitroFinaliza', NULL,
             'correcciones', coalesce(
               (SELECT jsonb_agg(c || '{"nombre": null}'::jsonb) FROM jsonb_array_elements(p.acta_liga -> 'correcciones') c),
               '[]'::jsonb))
      FROM partidos_detalle pd
     WHERE pd.id = p.id AND pd.fecha_hora < v_limite_temporadas AND p.acta_liga IS NOT NULL
       AND (p.acta_liga ->> 'arbitroInicia' IS NOT NULL OR p.acta_liga ->> 'arbitroFinaliza' IS NOT NULL
            OR jsonb_path_exists(p.acta_liga, '$.correcciones[*] ? (@.nombre != null)'));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('actas_liga', v_n);
  END IF;

  RETURN v_resultado;
END
$_$;


ALTER FUNCTION "public"."purgar_datos_vencidos"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_persona_id uuid;
BEGIN
  SELECT persona_id INTO v_persona_id FROM usuarios WHERE id = p_usuario_id;
  IF v_persona_id IS NULL THEN
    RETURN false;
  END IF;

  -- Quien gestiona personas en su club; una secretaría no toca las cuentas
  -- de quien tiene un rol de dirección (igual que en `persona_roles`).
  IF NOT (
    app_es_sistema()
    OR (
      puede_gestionar_personas()
      AND persona_es_de_mi_club(v_persona_id)
      AND (
        es_admin()
        OR NOT EXISTS (
          SELECT 1 FROM persona_roles pr
           WHERE pr.persona_id = v_persona_id
             AND pr.rol IN ('admin', 'secretaria', 'director_tecnico', 'responsable_material')
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Sin permiso para quitar la verificación en dos pasos de esta cuenta' USING ERRCODE = '42501';
  END IF;

  UPDATE credenciales_usuario
     SET totp_secreto_cifrado = NULL, totp_activado_en = NULL, totp_ultimo_paso = NULL, totp_codigos_recuperacion = '{}'
   WHERE usuario_id = p_usuario_id AND totp_activado_en IS NOT NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  SELECT coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'credenciales_usuario',
         p_usuario_id,
         v_persona_id,
         'UPDATE',
         '{"segundo_factor": true}'::jsonb,
         '{"segundo_factor": false}'::jsonb
    FROM personas p
   WHERE p.id = v_persona_id;
  RETURN true;
END
$$;


ALTER FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_asignado uuid;
  v_real uuid;
  v_estado text;
  v_equipo_id uuid;
  v_es_del_equipo boolean;
  v_nuevo_real uuid;
begin
  select p.entrenador_id, p.entrenador_real_id, p.estado, e.equipo_id
    into v_asignado, v_real, v_estado, v_equipo_id
    from partidos p
    join eventos e on e.id = p.evento_id
   where p.id = p_partido_id;

  if not found then
    raise exception 'Partido no encontrado';
  end if;

  if v_estado = 'cancelado' then
    raise exception 'No se puede reasignar un partido cancelado';
  end if;

  select exists (
    select 1 from equipos
     where id = v_equipo_id
       and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_es_del_equipo;

  if not (puede_gestionar_deportivo() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_del_equipo) then
    raise exception 'No tienes permiso para reasignar este partido';
  end if;

  v_nuevo_real := case
    when p_nuevo_entrenador_id is null or p_nuevo_entrenador_id = v_asignado then null
    else p_nuevo_entrenador_id
  end;

  if v_nuevo_real is not null and not usuario_activo_con_rol(v_nuevo_real, array['entrenador']) then
    raise exception 'Solo se puede reasignar a un entrenador activo';
  end if;

  update partidos set entrenador_real_id = v_nuevo_real where id = p_partido_id;

  if coalesce(v_real, v_asignado) is distinct from coalesce(v_nuevo_real, v_asignado) then
    insert into historial_reasignaciones (partido_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_partido_id, v_equipo_id, coalesce(v_real, v_asignado), coalesce(v_nuevo_real, v_asignado), app_current_user_id());
  end if;
end;
$$;


ALTER FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") OWNER TO "postgres";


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

  if not (puede_gestionar_deportivo() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  if p_nuevo_entrenador_id is not null
     and p_nuevo_entrenador_id is distinct from v_asignado
     and not usuario_activo_con_rol(p_nuevo_entrenador_id, array['entrenador']) then
    raise exception 'Solo se puede reasignar a un entrenador activo';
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


ALTER FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") OWNER TO "postgres";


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
    select 1 from incidencias i
      join operaciones o on o.id = i.operacion_id
     where o.partido_id = p_partido_id and i.tipo = 'conflicto_horario' and o.estado = 'abierta'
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

    perform crear_incidencia(
      'conflicto_horario',
      'El entrenador ' || coalesce(v_nombre_entrenador, '(sin nombre)')
        || ' lleva este partido el ' || to_char(v_fecha_hora at time zone zona_horaria_club(), 'DD/MM/YYYY')
        || ' a las ' || to_char(v_fecha_hora at time zone zona_horaria_club(), 'HH24:MI')
        || ' y tiene otro que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
      app_current_user_id(),
      p_partido_id => p_partido_id
    );
  elsif v_otro is null and v_tiene_abierta then
    v_origen_previo := current_setting('app.origen_incidencia', true);
    perform set_config('app.origen_incidencia', 'automatico', true);

    update operaciones o
       set estado = 'resuelta'
      from incidencias i
     where i.operacion_id = o.id
       and o.partido_id = p_partido_id
       and i.tipo = 'conflicto_horario'
       and o.estado = 'abierta';

    perform set_config('app.origen_incidencia', coalesce(v_origen_previo, ''), true);
  end if;
end;
$$;


ALTER FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_partido_id uuid;
begin
  if p_entrenador_id is null then
    return;
  end if;

  for v_partido_id in
    select p.id
      from partidos p
      join eventos e on e.id = p.evento_id
     where coalesce(p.entrenador_real_id, p.entrenador_id) = p_entrenador_id
       and (
         (e.fecha_hora >= now() - interval '120 minutes'
          and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento'))
         or exists (
           select 1 from incidencias i
             join operaciones o on o.id = i.operacion_id
            where o.partido_id = p.id and i.tipo = 'conflicto_horario' and o.estado = 'abierta'
         )
       )
  loop
    perform recalcular_conflicto_partido(v_partido_id);
  end loop;
end;
$$;


ALTER FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalcular_username_nominal"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE usuarios u
     SET username = generar_username_nominal(NEW.nombre_pila, NEW.primer_apellido, NEW.segundo_apellido, u.id)
   WHERE u.persona_id = NEW.id;
  RETURN NULL;
END
$$;


ALTER FUNCTION "public"."recalcular_username_nominal"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."registrar_cambio_balones"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_cambio', true), ''), 'manual');
  v_usuario uuid := case when v_origen = 'automatico' then null else app_current_user_id() end;
begin
  if new.balones_recibidos is distinct from old.balones_recibidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_recibidos', old.balones_recibidos, new.balones_recibidos, v_usuario, v_origen);
  end if;

  if new.balones_perdidos is distinct from old.balones_perdidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_perdidos', old.balones_perdidos, new.balones_perdidos, v_usuario, v_origen);
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."registrar_cambio_balones"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."registrar_exportacion_datos"("p_persona_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  insert into auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  select coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'personas',
         p_persona_id,
         p_persona_id,
         'EXPORTAR'
    from (select p_persona_id as id) x
    left join personas p on p.id = x.id
$$;


ALTER FUNCTION "public"."registrar_exportacion_datos"("p_persona_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."registrar_lectura_dni"("p_persona_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  insert into auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  select coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'datos_federativos_persona',
         p_persona_id,
         p_persona_id,
         'VER_DNI'
    from (select p_persona_id as id) x
    left join personas p on p.id = x.id
$$;


ALTER FUNCTION "public"."registrar_lectura_dni"("p_persona_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."registrar_resolucion_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_incidencia', true), ''), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else app_current_user_id() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."registrar_resolucion_incidencia"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with deportistas as (
    select ed.persona_id
      from partidos p
      join eventos ev on ev.id = p.evento_id
      join equipo_deportistas ed on ed.equipo_id = ev.equipo_id and ed.fecha_baja is null
     where p.id = p_partido_id
    union
    select cp.deportista_id from convocatorias_partido cp where cp.partido_id = p_partido_id
  )
  select case
    when exists (
      select 1 from partidos p
        join eventos ev on ev.id = p.evento_id
        join equipos e on e.id = ev.equipo_id
       where p.id = p_partido_id
         and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id, coalesce(p.entrenador_real_id, p.entrenador_id))
    ) then 'anotar'
    when exists (
      select 1 from familia_tutores ft
        join familiares_deportista fd on fd.familia_id = ft.familia_id
        join deportistas d on d.persona_id = fd.persona_deportista_id
       where ft.persona_id = app_persona_id() and fd.persona_deportista_id <> ft.persona_id
    ) then 'anotar'
    when exists (select 1 from deportistas d where d.persona_id = app_persona_id()) then 'seguir'
  end
$$;


ALTER FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) RETURNS TABLE("partido_id" "uuid", "sets_local" smallint, "sets_visitante" smallint, "puntos_sets" "jsonb", "pendiente" boolean, "con_cronologia" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select distinct on (p.id)
         p.id,
         m.sets_local,
         m.sets_visitante,
         case when m.estado = 'terminado' then m.puntos_sets end,
         m.codigo is not null and m.recogido_en is null and m.estado <> 'terminado'
           and ev.fecha_hora <= now() + interval '1 hour' and ev.fecha_hora > now() - interval '24 hours',
         case
           when m.cronologia is null then false
           when m.estado <> 'terminado' and ev.fecha_hora > now() - interval '24 hours' then false
           else ve_cronologia_marcador(p.id)
         end
    from marcadores_partido m
    join partidos p on p.id in (m.partido_id, m.partido_derbi_id)
    join eventos ev on ev.id = p.evento_id
   where p.id = any(p_partido_ids)
     and ((select app_es_sistema()) or (select app_club_id()) is not null)
   order by p.id, (m.partido_id = p.id) desc;
$$;


ALTER FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) OWNER TO "postgres";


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


ALTER FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_actual record;
  v_reportado_por uuid := app_current_user_id();
begin
  if app_es_sistema() then
    select coalesce(s.entrenador_real_id, s.entrenador_asignado_id)
      into v_reportado_por
      from sesiones s
     where s.id = p_sesion_id;
  elsif v_reportado_por is null or not puede_reportar_incidencia(p_sesion_id, p_partido_id) then
    raise exception 'No tienes permiso para reportar esta incidencia';
  end if;
  if (p_sesion_id is null) = (p_partido_id is null) then
    raise exception 'La incidencia de balones es de una sesión o de un partido';
  end if;
  if p_origen not in ('inicio', 'fin', 'partido') then
    raise exception 'Origen de balones no válido';
  end if;
  if coalesce(p_faltantes, 0) > 0 and p_cancha_id is null then
    raise exception 'La incidencia de balones necesita la cancha';
  end if;

  -- Una sola incidencia de balones por sesión y origen, o por partido: se
  -- bloquea la sesión o el partido para que dos llamadas a la vez no creen
  -- dos (la ubicación vive en operaciones y no admite un índice único
  -- junto con el origen, que vive en incidencias).
  if p_sesion_id is not null then
    perform 1 from sesiones where id = p_sesion_id for no key update;
  else
    perform 1 from partidos where id = p_partido_id for no key update;
  end if;

  select i.id, o.estado, i.balones_faltantes
    into v_actual
    from incidencias i
    join operaciones o on o.id = i.operacion_id
   where i.origen_balones = p_origen
     and ((p_sesion_id is not null and o.sesion_id = p_sesion_id)
       or (p_partido_id is not null and o.partido_id = p_partido_id));

  if coalesce(p_faltantes, 0) <= 0 then
    if found and v_actual.estado = 'abierta' then
      -- La incidencia cae en cascada con su operación.
      delete from operaciones where id = v_actual.id;
    end if;
    return null;
  end if;

  if not found then
    return crear_incidencia(
      'material',
      p_descripcion,
      v_reportado_por,
      p_sesion_id => p_sesion_id,
      p_partido_id => p_partido_id,
      p_pabellon_id => p_pabellon_id,
      p_cancha_id => p_cancha_id,
      p_tipo_balon => p_tipo_balon,
      p_balones_faltantes => p_faltantes,
      p_origen_balones => p_origen
    );
  end if;

  if v_actual.balones_faltantes is distinct from p_faltantes then
    update incidencias
       set balones_faltantes = p_faltantes,
           tipo_balon = p_tipo_balon
     where id = v_actual.id;
    update operaciones
       set cancha_id = p_cancha_id,
           pabellon_id = p_pabellon_id,
           descripcion = p_descripcion,
           estado = 'abierta'
     where id = v_actual.id;
  end if;
  return null;
end;
$$;


ALTER FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_persona personas%ROWTYPE;
  v_hoy date := fecha_hoy_club();
  v_baja date;
BEGIN
  SELECT * INTO v_persona FROM personas WHERE id = p_persona_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La persona no existe';
  END IF;

  IF NOT (app_es_sistema() OR (es_admin() AND v_persona.club_id = app_club_id())) THEN
    RAISE EXCEPTION 'Solo un administrador puede suprimir datos personales';
  END IF;
  IF v_persona.suprimida_en IS NOT NULL THEN
    RAISE EXCEPTION 'Los datos de esta persona ya están suprimidos';
  END IF;
  IF EXISTS (SELECT 1 FROM persona_roles WHERE persona_id = p_persona_id AND rol = 'admin') THEN
    RAISE EXCEPTION 'No se puede suprimir a un administrador: quítale antes el rol';
  END IF;
  -- Una familia con hijos en activo no puede quedarse sin ningún tutor.
  IF EXISTS (
    SELECT 1
      FROM familia_tutores ft
     WHERE ft.persona_id = p_persona_id
       AND NOT EXISTS (
         SELECT 1 FROM familia_tutores otro
          WHERE otro.familia_id = ft.familia_id AND otro.persona_id <> p_persona_id
       )
       AND EXISTS (
         SELECT 1 FROM familiares_deportista fd
           JOIN personas hijo ON hijo.id = fd.persona_deportista_id
          WHERE fd.familia_id = ft.familia_id AND hijo.fecha_baja IS NULL
       )
  ) THEN
    RAISE EXCEPTION 'Es el único tutor de una familia con deportistas en activo: añade otro tutor o da de baja a los deportistas antes';
  END IF;

  v_baja := coalesce(v_persona.fecha_baja, v_hoy);

  PERFORM set_config('app.supresion_persona_id', p_persona_id::text, true);

  IF p_con_copia THEN
    INSERT INTO datos_bloqueados_persona (persona_id, club_id, datos, purgar_acuses_desde, purgar_desde)
    VALUES (
      p_persona_id,
      v_persona.club_id,
      jsonb_build_object(
        'persona', to_jsonb(v_persona),
        'datos_federativos', (SELECT to_jsonb(d) FROM datos_federativos_persona d WHERE d.persona_id = p_persona_id),
        'usuarios', (SELECT jsonb_agg(to_jsonb(u) - 'password_hash') FROM usuarios u WHERE u.persona_id = p_persona_id),
        'roles', (SELECT jsonb_agg(to_jsonb(r)) FROM persona_roles r WHERE r.persona_id = p_persona_id),
        'familia_tutores', (SELECT jsonb_agg(to_jsonb(ft)) FROM familia_tutores ft WHERE ft.persona_id = p_persona_id),
        'familiares_deportista', (SELECT jsonb_agg(to_jsonb(fd)) FROM familiares_deportista fd WHERE fd.persona_deportista_id = p_persona_id),
        'acuses', (
          SELECT jsonb_agg(to_jsonb(a))
            FROM aceptaciones_textos_legales a
           WHERE a.en_nombre_de_persona_id = p_persona_id
              OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p_persona_id)
        ),
        'motivos_asistencia', (
          SELECT jsonb_agg(jsonb_build_object('asistencia_id', ae.id, 'evento_id', ae.evento_id, 'motivo', ae.motivo))
            FROM asistencias_evento ae
           WHERE ae.deportista_id = p_persona_id AND ae.motivo IS NOT NULL
        )
      ),
      (v_baja + interval '3 years')::date,
      (v_baja + interval '5 years')::date
    );
  END IF;

  UPDATE asistencias_evento SET motivo = NULL
   WHERE deportista_id = p_persona_id AND motivo IS NOT NULL;

  UPDATE equipo_deportistas SET fecha_baja = greatest(fecha_alta, v_hoy)
   WHERE persona_id = p_persona_id AND fecha_baja IS NULL;

  -- Acuses hechos en nombre de la persona (por su tutor): no caen en
  -- cascada porque la fila de `personas` no se borra.
  DELETE FROM aceptaciones_textos_legales WHERE en_nombre_de_persona_id = p_persona_id;
  DELETE FROM datos_federativos_persona WHERE persona_id = p_persona_id;
  DELETE FROM familia_tutores WHERE persona_id = p_persona_id;
  DELETE FROM familiares_deportista WHERE persona_deportista_id = p_persona_id;
  DELETE FROM persona_roles WHERE persona_id = p_persona_id;
  -- Todas las FK a `usuarios` tienen ON DELETE (CASCADE o SET NULL).
  DELETE FROM usuarios WHERE persona_id = p_persona_id;

  UPDATE personas
     SET nombre_pila = 'Persona suprimida',
         primer_apellido = '·',
         segundo_apellido = left(p_persona_id::text, 8),
         fecha_nacimiento = NULL,
         fecha_nacimiento_solo_anio = false,
         mayor_de_14_sin_fecha = false,
         telefono = NULL,
         email = NULL,
         direccion = NULL,
         fecha_baja = v_baja,
         suprimida_en = now()
   WHERE id = p_persona_id;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  VALUES (v_persona.club_id, app_current_user_id(), auditoria_contexto_actual(), 'personas', p_persona_id, p_persona_id, 'SUPRIMIR');

  PERFORM set_config('app.supresion_persona_id', '', true);
END
$$;


ALTER FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."temporada_activa_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id from temporadas where activa = true limit 1
$$;


ALTER FUNCTION "public"."temporada_activa_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."textos_legales_fijar_hash"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  new.hash := encode(sha256(convert_to(new.contenido, 'UTF8')), 'hex');
  return new;
end;
$$;


ALTER FUNCTION "public"."textos_legales_fijar_hash"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."textos_legales_inmutable"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  raise exception 'textos_legales es inmutable: publica una versión nueva en vez de modificar o borrar la %', old.version;
end;
$$;


ALTER FUNCTION "public"."textos_legales_inmutable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ultima_migracion_aplicada"() RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nombre text;
begin
  if to_regclass('public.pgmigrations') is null then
    return null;
  end if;
  execute 'select name from public.pgmigrations order by run_on desc, id desc limit 1' into v_nombre;
  return v_nombre;
end;
$$;


ALTER FUNCTION "public"."ultima_migracion_aplicada"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."username_nominal_base"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_nombre text := username_nominal_normalizar(p_nombre_pila);
  v_apellido text;
  v_sin_particulas text;
  v_apellidos text := '';
BEGIN
  FOREACH v_apellido IN ARRAY ARRAY[p_primer_apellido, p_segundo_apellido] LOOP
    v_sin_particulas := array_to_string(ARRAY(
      SELECT w FROM regexp_split_to_table(lower(btrim(coalesce(v_apellido, ''))), '\s+') w
       WHERE w NOT IN ('de', 'del', 'la', 'las', 'los')
    ), '');
    v_apellidos := v_apellidos || left(username_nominal_normalizar(coalesce(nullif(v_sin_particulas, ''), v_apellido)), 3);
  END LOOP;

  IF v_nombre = '' THEN
    v_nombre := 'usuario';
  END IF;
  IF v_apellidos = '' THEN
    RETURN v_nombre;
  END IF;
  RETURN v_nombre || '.' || v_apellidos;
END
$$;


ALTER FUNCTION "public"."username_nominal_base"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."username_nominal_normalizar"("p_texto" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  -- Primero fuera tildes (también en mayúscula: con un collation C,
  -- lower() no toca las letras no ASCII) y después a minúsculas.
  select regexp_replace(
    lower(translate(
      coalesce(p_texto, ''),
      'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçý',
      'AAAAAAEEEEIIIIOOOOOUUUUNCYaaaaaaeeeeiiiiooooouuuuncy'
    )),
    '[^a-z]', '', 'g'
  )
$$;


ALTER FUNCTION "public"."username_nominal_normalizar"("p_texto" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."uso_almacenamiento"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_buckets jsonb;
BEGIN
  IF NOT es_admin() THEN
    RAISE EXCEPTION 'Solo el administrador consulta el uso del almacenamiento';
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    BEGIN
      EXECUTE $consulta$
        select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket_id, 'bytes', bytes, 'archivos', archivos) order by bytes desc), '[]'::jsonb)
          from (select bucket_id, sum(coalesce((metadata->>'size')::bigint, 0))::bigint as bytes, count(*)::integer as archivos
                  from storage.objects group by bucket_id) b
      $consulta$ INTO v_buckets;
    EXCEPTION WHEN insufficient_privilege THEN
      v_buckets := NULL;
    END;
  END IF;

  RETURN jsonb_build_object(
    'base_bytes', pg_database_size(current_database()),
    'tablas', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('tabla', relname, 'bytes', bytes, 'filas', filas) ORDER BY bytes DESC), '[]'::jsonb)
        FROM (SELECT c.relname, pg_total_relation_size(c.oid) AS bytes, greatest(c.reltuples, 0)::bigint AS filas
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind = 'r'
               ORDER BY 2 DESC LIMIT 8) t
    ),
    'buckets', v_buckets
  );
END
$_$;


ALTER FUNCTION "public"."uso_almacenamiento"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = p_usuario_id
       and u.activo
       and pr.rol = any(p_roles)
  );
$$;


ALTER FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validar_entrenador_horario"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.entrenador_habitual_id is not null
     and (tg_op = 'INSERT' or new.entrenador_habitual_id is distinct from old.entrenador_habitual_id)
     and not usuario_activo_con_rol(new.entrenador_habitual_id, array['entrenador']) then
    raise exception 'El entrenador habitual debe ser un entrenador activo' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validar_entrenador_horario"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validar_entrenadores_equipo"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.entrenador_principal_id is not null
     and (tg_op = 'INSERT' or new.entrenador_principal_id is distinct from old.entrenador_principal_id)
     and not usuario_activo_con_rol(new.entrenador_principal_id, array['entrenador']) then
    raise exception 'El entrenador principal debe ser un entrenador activo' using errcode = '23514';
  end if;
  if new.entrenador_secundario_id is not null
     and (tg_op = 'INSERT' or new.entrenador_secundario_id is distinct from old.entrenador_secundario_id)
     and not usuario_activo_con_rol(new.entrenador_secundario_id, array['entrenador']) then
    raise exception 'El segundo entrenador debe ser un entrenador activo' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validar_entrenadores_equipo"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validar_entrenadores_partido"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_principal uuid;
begin
  if new.entrenador_id is not null
     and (tg_op = 'INSERT' or new.entrenador_id is distinct from old.entrenador_id) then
    select eq.entrenador_principal_id
      into v_principal
      from eventos e
      join equipos eq on eq.id = e.equipo_id
     where e.id = new.evento_id;
    if new.entrenador_id is distinct from v_principal
       and not usuario_activo_con_rol(new.entrenador_id, array['entrenador']) then
      raise exception 'El entrenador del partido debe ser un entrenador activo' using errcode = '23514';
    end if;
  end if;
  if new.entrenador_real_id is not null
     and (tg_op = 'INSERT' or new.entrenador_real_id is distinct from old.entrenador_real_id)
     and not usuario_activo_con_rol(new.entrenador_real_id, array['entrenador']) then
    raise exception 'Solo se puede reasignar a un entrenador activo' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validar_entrenadores_partido"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validar_entrenadores_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_habitual uuid;
begin
  select h.entrenador_habitual_id
    into v_habitual
    from eventos e
    join horarios_planificados h on h.id = e.horario_planificado_id
   where e.id = new.evento_id;

  if new.entrenador_asignado_id is not null
     and new.entrenador_asignado_id is distinct from old.entrenador_asignado_id
     and new.entrenador_asignado_id is distinct from v_habitual
     and not usuario_activo_con_rol(new.entrenador_asignado_id, array['entrenador']) then
    raise exception 'El entrenador asignado debe ser un entrenador activo' using errcode = '23514';
  end if;
  if new.entrenador_real_id is not null
     and new.entrenador_real_id is distinct from old.entrenador_real_id
     and new.entrenador_real_id is distinct from v_habitual
     and new.entrenador_real_id is distinct from new.entrenador_asignado_id
     and not usuario_activo_con_rol(new.entrenador_real_id, array['entrenador']) then
    raise exception 'Solo se puede reasignar a un entrenador activo' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validar_entrenadores_sesion"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validar_responsable_operacion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.responsable_id is not null
     and (tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id)
     and not usuario_activo_con_rol(new.responsable_id, array['admin', 'director_tecnico', 'responsable_material']) then
    raise exception 'El responsable debe ser una persona activa con acceso a Operaciones' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validar_responsable_operacion"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select puede_gestionar_deportivo()
      or puede_gestionar_personas()
      or relacion_marcador_partido(p_partido_id) is not null
      or exists (
        select 1 from marcadores_partido m
         where p_partido_id in (m.partido_id, m.partido_derbi_id)
           and (relacion_marcador_partido(m.partido_id) is not null or relacion_marcador_partido(m.partido_derbi_id) is not null)
      );
$$;


ALTER FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."zona_horaria_club"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce((select zona_horaria from clubes limit 1), 'Europe/Madrid')
$$;


ALTER FUNCTION "public"."zona_horaria_club"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."aceptaciones_textos_legales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "texto_legal_id" "uuid" NOT NULL,
    "tipo" "text" DEFAULT 'acuse_informacion'::"text" NOT NULL,
    "en_nombre_de_persona_id" "uuid",
    "aceptado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ip" "text",
    "user_agent" "text",
    CONSTRAINT "aceptaciones_textos_legales_tipo_check" CHECK (("tipo" = ANY (ARRAY['acuse_informacion'::"text"])))
);


ALTER TABLE "public"."aceptaciones_textos_legales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."asistencias_evento" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "evento_id" "uuid" NOT NULL,
    "deportista_id" "uuid" NOT NULL,
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "motivo" "text",
    "respondido_en" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "respondido_por" "uuid",
    CONSTRAINT "asistencias_evento_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'confirmado'::"text", 'rechazado'::"text"])))
);


ALTER TABLE "public"."asistencias_evento" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."auditoria_datos_personales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" NOT NULL,
    "usuario_id" "uuid",
    "contexto" "text" NOT NULL,
    "tabla" "text" NOT NULL,
    "registro_id" "uuid" NOT NULL,
    "persona_id" "uuid",
    "operacion" "text" NOT NULL,
    "valores_anteriores" "jsonb",
    "valores_nuevos" "jsonb",
    "creado_en" timestamp with time zone DEFAULT "clock_timestamp"() NOT NULL,
    CONSTRAINT "auditoria_datos_personales_contexto_chk" CHECK (("contexto" = ANY (ARRAY['usuario'::"text", 'sistema'::"text", 'directo'::"text"]))),
    CONSTRAINT "auditoria_datos_personales_operacion_chk" CHECK (("operacion" = ANY (ARRAY['INSERT'::"text", 'UPDATE'::"text", 'DELETE'::"text", 'VER_DNI'::"text", 'EXPORTAR'::"text", 'SUPRIMIR'::"text"])))
);


ALTER TABLE "public"."auditoria_datos_personales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."canchas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "pabellon_id" "uuid" NOT NULL,
    "nombre" "text" DEFAULT 'Pista única'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "disponible" boolean DEFAULT true NOT NULL,
    "cierre_fecha_fin" "date",
    "cerrado_en" timestamp with time zone,
    "cerrado_por" "uuid",
    CONSTRAINT "canchas_disponible_sin_cierre" CHECK (((("disponible" = true) AND ("cierre_fecha_fin" IS NULL) AND ("cerrado_en" IS NULL) AND ("cerrado_por" IS NULL)) OR ("disponible" = false)))
);


ALTER TABLE "public"."canchas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."canchas_balones" (
    "cancha_id" "uuid" NOT NULL,
    "tipo_balon" "text" NOT NULL,
    "cantidad" integer NOT NULL,
    CONSTRAINT "canchas_balones_cantidad_no_negativa" CHECK (("cantidad" >= 0)),
    CONSTRAINT "canchas_balones_tipo_valido" CHECK (("tipo_balon" ~ '^[a-z0-9_]{1,30}$'::"text"))
);


ALTER TABLE "public"."canchas_balones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."catalogo_competiciones_proveedor" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "external_id" "text" NOT NULL,
    "temporada_externa" "text" NOT NULL,
    "categoria" "text",
    "genero" "text",
    "division" "text",
    "grupo" "text",
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "tipo_competicion" "text"
);


ALTER TABLE "public"."catalogo_competiciones_proveedor" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cierres_pabellon" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "pabellon_id" "uuid" NOT NULL,
    "fecha" "date" NOT NULL,
    "asignado_a" "uuid",
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "completado_en" timestamp with time zone,
    "completado_por" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cierres_pabellon_completado_coherente" CHECK ((("estado" = 'pendiente'::"text") = ("completado_en" IS NULL))),
    CONSTRAINT "cierres_pabellon_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'completado'::"text"])))
);


ALTER TABLE "public"."cierres_pabellon" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cierres_pabellon_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "cierre_id" "uuid" NOT NULL,
    "item_id" "uuid",
    "texto" "text" NOT NULL,
    "requiere_foto" boolean NOT NULL,
    "orden" integer NOT NULL,
    "foto_ruta" "text",
    "foto_en" timestamp with time zone,
    CONSTRAINT "cierres_pabellon_items_foto_coherente" CHECK ((("foto_ruta" IS NULL) = ("foto_en" IS NULL)))
);


ALTER TABLE "public"."cierres_pabellon_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."clasificaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "competicion_id" "uuid" NOT NULL,
    "equipo_nombre" "text" NOT NULL,
    "equipo_id" "uuid",
    "posicion" integer,
    "puntos" integer,
    "partidos_jugados" integer,
    "partidos_ganados" integer,
    "partidos_perdidos" integer,
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "club_id_externo" "text",
    "partidos_ganados_3" integer,
    "partidos_ganados_2" integer,
    "partidos_perdidos_1" integer,
    "partidos_perdidos_0" integer,
    "sets_favor" integer,
    "sets_contra" integer,
    "puntos_favor" integer,
    "puntos_contra" integer
);


ALTER TABLE "public"."clasificaciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."clubes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "escudo_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "razon_social" "text",
    "cif" "text",
    "domicilio" "text",
    "email_proteccion_datos" "text",
    "dpd_contacto" "text",
    "nombre_corto" "text" NOT NULL,
    "subtitulo" "text",
    "ciudad" "text",
    "email_contacto" "text",
    "telefono" "text",
    "web" "text",
    "descripcion" "text",
    "numero_registro" "text",
    "fecha_constitucion" "date",
    "red_instagram" "text",
    "red_x" "text",
    "red_facebook" "text",
    "red_youtube" "text",
    "login_imagen_url" "text",
    "paleta" "jsonb",
    "duracion_entrenamiento_minutos" integer DEFAULT 90 NOT NULL,
    "patrocinadores_orden_aleatorio" boolean DEFAULT false NOT NULL,
    "zona_horaria" "text" DEFAULT 'Europe/Madrid'::"text" NOT NULL,
    "nombre_app" "text",
    "marcador_directo" boolean DEFAULT false NOT NULL,
    CONSTRAINT "clubes_duracion_entrenamiento_rango" CHECK ((("duracion_entrenamiento_minutos" >= 15) AND ("duracion_entrenamiento_minutos" <= 180))),
    CONSTRAINT "clubes_paleta_objeto" CHECK ((("paleta" IS NULL) OR ("jsonb_typeof"("paleta") = 'object'::"text"))),
    CONSTRAINT "clubes_zona_horaria_valida" CHECK ("public"."es_zona_horaria_valida"("zona_horaria"))
);


ALTER TABLE "public"."clubes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."competiciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "external_id" "text" NOT NULL,
    "temporada_externa" "text",
    "categoria" "text",
    "genero" "text",
    "division" "text",
    "grupo" "text",
    "nombre" "text",
    "estado_sync" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "ultima_sincronizacion_en" timestamp with time zone,
    "ultimo_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "tipo_competicion" "text",
    "fecha_fin" "date",
    "modalidad" "text" DEFAULT 'pista'::"text" NOT NULL,
    "sets_por_partido" smallint DEFAULT 5,
    "equipo_externo" "text",
    CONSTRAINT "competiciones_equipo_externo_check" CHECK ((("equipo_externo" IS NULL) OR ("equipo_externo" ~ '^[0-9]{1,20}$'::"text"))),
    CONSTRAINT "competiciones_estado_sync_check" CHECK (("estado_sync" = ANY (ARRAY['pendiente'::"text", 'sincronizado'::"text", 'error'::"text"]))),
    CONSTRAINT "competiciones_modalidad_check" CHECK (("modalidad" = ANY (ARRAY['pista'::"text", 'playa'::"text"]))),
    CONSTRAINT "competiciones_sets_playa_check" CHECK ((("modalidad" <> 'playa'::"text") OR ("sets_por_partido" IS DISTINCT FROM 5))),
    CONSTRAINT "competiciones_sets_por_partido_check" CHECK ((("sets_por_partido" IS NULL) OR ("sets_por_partido" = ANY (ARRAY[3, 5]))))
);


ALTER TABLE "public"."competiciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."configuracion_alertas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "codigo" "text" NOT NULL,
    "activa" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "actualizado_por" "uuid",
    CONSTRAINT "configuracion_alertas_codigo_check" CHECK (("codigo" = ANY (ARRAY['entrenamiento_insuficiente'::"text", 'pagina_no_encontrada'::"text", 'invitacion_no_aceptada'::"text", 'intentos_acceso_repetidos'::"text", 'acta_irregular'::"text", 'partido_sin_resultado'::"text"])))
);


ALTER TABLE "public"."configuracion_alertas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."convocatorias_partido" (
    "partido_id" "uuid" NOT NULL,
    "deportista_id" "uuid" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."convocatorias_partido" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."credenciales_usuario" (
    "usuario_id" "uuid" NOT NULL,
    "password_hash" "text",
    "google_id" "text",
    "totp_secreto_cifrado" "text",
    "totp_activado_en" timestamp with time zone,
    "totp_ultimo_paso" bigint,
    "totp_codigos_recuperacion" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    CONSTRAINT "credenciales_usuario_totp_activado_chk" CHECK ((("totp_activado_en" IS NULL) OR ("totp_secreto_cifrado" IS NOT NULL))),
    CONSTRAINT "credenciales_usuario_totp_codigos_chk" CHECK (("cardinality"("totp_codigos_recuperacion") <= 10)),
    CONSTRAINT "credenciales_usuario_totp_ultimo_paso_chk" CHECK (("totp_ultimo_paso" >= 0))
);


ALTER TABLE "public"."credenciales_usuario" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."datos_bloqueados_persona" (
    "persona_id" "uuid" NOT NULL,
    "club_id" "uuid" NOT NULL,
    "datos" "jsonb" NOT NULL,
    "bloqueado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "purgar_acuses_desde" "date" NOT NULL,
    "purgar_desde" "date" NOT NULL
);


ALTER TABLE "public"."datos_bloqueados_persona" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."datos_federativos_persona" (
    "persona_id" "uuid" NOT NULL,
    "dni" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."datos_federativos_persona" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipo_deportista_posiciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_deportista_id" "uuid" NOT NULL,
    "posicion" "text" NOT NULL,
    "es_principal" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "equipo_deportista_posiciones_posicion_check" CHECK (("posicion" = ANY (ARRAY['colocador'::"text", 'central'::"text", 'receptor_atacante'::"text", 'opuesto'::"text", 'libero'::"text"])))
);


ALTER TABLE "public"."equipo_deportista_posiciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipo_deportistas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "fecha_alta" "date" DEFAULT CURRENT_DATE NOT NULL,
    "fecha_baja" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "dorsal_camiseta" integer,
    "capitania" "text",
    CONSTRAINT "equipo_deportistas_capitania_check" CHECK (("capitania" = ANY (ARRAY['capitan'::"text", 'subcapitan'::"text"]))),
    CONSTRAINT "equipo_deportistas_dorsal_camiseta_check" CHECK ((("dorsal_camiseta" IS NULL) OR (("dorsal_camiseta" >= 0) AND ("dorsal_camiseta" <= 99)))),
    CONSTRAINT "equipo_deportistas_fechas_check" CHECK ((("fecha_baja" IS NULL) OR ("fecha_baja" >= "fecha_alta")))
);


ALTER TABLE "public"."equipo_deportistas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "tipo_liga" "text",
    "categoria" "text",
    "genero" "text",
    "entrenador_principal_id" "uuid",
    "entrenador_secundario_id" "uuid",
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "temporada_id" "uuid" DEFAULT "public"."temporada_activa_id"() NOT NULL,
    CONSTRAINT "equipos_categoria_check" CHECK (("categoria" = ANY (ARRAY['benjamin'::"text", 'alevin'::"text", 'infantil'::"text", 'cadete'::"text", 'juvenil'::"text", 'junior'::"text", 'senior'::"text", 'primera_nacional'::"text", 'superliga2'::"text", 'superliga1'::"text"]))),
    CONSTRAINT "equipos_genero_check" CHECK (("genero" = ANY (ARRAY['masculino'::"text", 'femenino'::"text", 'mixto'::"text"]))),
    CONSTRAINT "equipos_tipo_liga_check" CHECK (("tipo_liga" = ANY (ARRAY['federado'::"text", 'ads'::"text", 'nacional'::"text", 'adultos'::"text"])))
);


ALTER TABLE "public"."equipos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."escudos_clubes" (
    "proveedor_code" "text" NOT NULL,
    "club_id_externo" "text" NOT NULL,
    "url" "text",
    "descargado_en" timestamp with time zone,
    "intentado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "escudos_clubes_descargado_check" CHECK ((("url" IS NULL) = ("descargado_en" IS NULL)))
);


ALTER TABLE "public"."escudos_clubes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."evento_canchas" (
    "evento_id" "uuid" NOT NULL,
    "cancha_id" "uuid" NOT NULL
);


ALTER TABLE "public"."evento_canchas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."eventos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" DEFAULT 'entrenamiento'::"text" NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    "horario_planificado_id" "uuid",
    "fecha_hora" timestamp with time zone NOT NULL,
    "duracion_minutos" integer,
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "motivo_cancelacion" "text",
    "conflicto_aviso" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "eventos_duracion_minutos_check" CHECK ((("duracion_minutos" IS NULL) OR (("duracion_minutos" > 0) AND ("duracion_minutos" <= 180)))),
    CONSTRAINT "eventos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'cancelado'::"text"]))),
    CONSTRAINT "eventos_motivo_cancelacion_check" CHECK ((("motivo_cancelacion" IS NULL) OR ("motivo_cancelacion" = ANY (ARRAY['ausencia_entrenador'::"text", 'faltan_jugadores'::"text", 'problema_pabellon'::"text", 'climatologia_adversa'::"text", 'material_insuficiente'::"text", 'otros'::"text"])))),
    CONSTRAINT "eventos_tipo_check" CHECK (("tipo" = ANY (ARRAY['entrenamiento'::"text", 'partido'::"text", 'torneo'::"text"])))
);


ALTER TABLE "public"."eventos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."familia_tutores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "familia_id" "uuid" NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "es_contacto_principal" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."familia_tutores" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."familiares_deportista" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "familia_id" "uuid" NOT NULL,
    "persona_deportista_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."familiares_deportista" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."familias" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "observaciones" "text",
    "activo" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."familias" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_balones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sesion_id" "uuid" NOT NULL,
    "campo" "text" NOT NULL,
    "valor_anterior" integer,
    "valor_nuevo" integer,
    "cambiado_por" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    "origen" "text" DEFAULT 'manual'::"text" NOT NULL,
    CONSTRAINT "historial_balones_campo_check" CHECK (("campo" = ANY (ARRAY['balones_recibidos'::"text", 'balones_perdidos'::"text"]))),
    CONSTRAINT "historial_balones_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'automatico'::"text"]))),
    CONSTRAINT "historial_balones_valores_no_negativos_check" CHECK (((("valor_anterior" IS NULL) OR ("valor_anterior" >= 0)) AND (("valor_nuevo" IS NULL) OR ("valor_nuevo" >= 0))))
);


ALTER TABLE "public"."historial_balones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_cancelaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sesion_id" "uuid",
    "horario_planificado_id" "uuid",
    "fecha_ocurrencia" "date",
    "equipo_id" "uuid",
    "cancha_id" "uuid",
    "accion" "text" NOT NULL,
    "motivo" "text",
    "actor_id" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "historial_cancelaciones_accion_check" CHECK (("accion" = ANY (ARRAY['cancelada'::"text", 'deshecha'::"text"]))),
    CONSTRAINT "historial_cancelaciones_motivo_check" CHECK (((("accion" = 'cancelada'::"text") AND ("motivo" = ANY (ARRAY['ausencia_entrenador'::"text", 'faltan_jugadores'::"text", 'problema_pabellon'::"text", 'climatologia_adversa'::"text", 'material_insuficiente'::"text", 'otros'::"text"]))) OR (("accion" = 'deshecha'::"text") AND ("motivo" = ANY (ARRAY['ya_no_aplica_motivo'::"text", 'cancelado_por_error'::"text"])))))
);


ALTER TABLE "public"."historial_cancelaciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_cierres_automaticos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sesion_id" "uuid" NOT NULL,
    "comentario" "text" NOT NULL,
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."historial_cierres_automaticos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_intentos_acceso_bloqueado" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "usuario_id" "uuid",
    "tipo" "text" NOT NULL,
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "historial_intentos_acceso_bloqueado_tipo_check" CHECK (("tipo" = ANY (ARRAY['login'::"text", 'recuperacion_contrasena'::"text"])))
);


ALTER TABLE "public"."historial_intentos_acceso_bloqueado" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_operaciones_responsable" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "operacion_id" "uuid",
    "area_anterior" "text",
    "area_nueva" "text",
    "responsable_anterior_id" "uuid",
    "responsable_nuevo_id" "uuid",
    "cambiado_por" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."historial_operaciones_responsable" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_reasignaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sesion_id" "uuid",
    "equipo_id" "uuid",
    "entrenador_anterior_id" "uuid",
    "entrenador_nuevo_id" "uuid",
    "reasignado_por" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    "partido_id" "uuid",
    CONSTRAINT "historial_reasignaciones_max_un_origen" CHECK ((NOT (("sesion_id" IS NOT NULL) AND ("partido_id" IS NOT NULL))))
);


ALTER TABLE "public"."historial_reasignaciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."historial_sincronizaciones_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "competicion_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "resultado" "text" NOT NULL,
    "detalle" "text",
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "historial_sincronizaciones_competicion_resultado_check" CHECK (("resultado" = ANY (ARRAY['exito'::"text", 'error'::"text"])))
);


ALTER TABLE "public"."historial_sincronizaciones_competicion" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."horarios_ocurrencias_canceladas" (
    "horario_planificado_id" "uuid" NOT NULL,
    "fecha" "date" NOT NULL,
    "motivo" "text" NOT NULL,
    "cancelado_por" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "horarios_ocurrencias_canceladas_motivo_check" CHECK (("motivo" = ANY (ARRAY['ausencia_entrenador'::"text", 'faltan_jugadores'::"text", 'problema_pabellon'::"text", 'climatologia_adversa'::"text", 'material_insuficiente'::"text", 'otros'::"text"])))
);


ALTER TABLE "public"."horarios_ocurrencias_canceladas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."horarios_planificados" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "cancha_id" "uuid" NOT NULL,
    "entrenador_habitual_id" "uuid",
    "dia_semana" integer NOT NULL,
    "hora_inicio" time without time zone NOT NULL,
    "vigente_desde" "date" DEFAULT CURRENT_DATE NOT NULL,
    "vigente_hasta" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "duracion_minutos" integer DEFAULT 90 NOT NULL,
    "fusionado_con_id" "uuid",
    "compartido_con_id" "uuid",
    CONSTRAINT "horarios_planificados_compartido_no_autorreferencia" CHECK ((("compartido_con_id" IS NULL) OR ("compartido_con_id" <> "id"))),
    CONSTRAINT "horarios_planificados_dia_semana_check" CHECK ((("dia_semana" >= 0) AND ("dia_semana" <= 6))),
    CONSTRAINT "horarios_planificados_duracion_minutos_check" CHECK ((("duracion_minutos" > 0) AND ("duracion_minutos" <= 180))),
    CONSTRAINT "horarios_planificados_fusion_no_autorreferencia" CHECK ((("fusionado_con_id" IS NULL) OR ("fusionado_con_id" <> "id"))),
    CONSTRAINT "horarios_planificados_vigencia_check" CHECK ((("vigente_hasta" IS NULL) OR ("vigente_hasta" >= "vigente_desde")))
);


ALTER TABLE "public"."horarios_planificados" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."incidencias" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "foto_ruta" "text",
    "foto_error" "text",
    "operacion_id" "uuid" NOT NULL,
    "tipo_balon" "text",
    "balones_faltantes" integer,
    "origen_balones" "text",
    CONSTRAINT "incidencias_balones_coherentes" CHECK (((("origen_balones" IS NULL) AND ("tipo_balon" IS NULL) AND ("balones_faltantes" IS NULL)) OR (("origen_balones" = ANY (ARRAY['inicio'::"text", 'fin'::"text", 'partido'::"text"])) AND ("tipo_balon" IS NOT NULL) AND ("balones_faltantes" > 0) AND ("tipo" = 'material'::"text"))))
);


ALTER TABLE "public"."incidencias" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."intentos_acceso" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "identificador_hash" "text" NOT NULL,
    "ip_hash" "text",
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "bloqueado_hasta" timestamp with time zone,
    CONSTRAINT "intentos_acceso_bloqueado_hasta_check" CHECK ((("tipo" = 'bloqueo_login'::"text") = ("bloqueado_hasta" IS NOT NULL))),
    CONSTRAINT "intentos_acceso_tipo_check" CHECK (("tipo" = ANY (ARRAY['fallo_login'::"text", 'bloqueo_login'::"text", 'recuperacion'::"text", 'cambio_email'::"text", 'cambio_email_destino'::"text"])))
);


ALTER TABLE "public"."intentos_acceso" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_arbitros_asignaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "jornada_id" "uuid",
    "partido_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_arbitros_asignaciones_un_nivel_check" CHECK ((("jornada_id" IS NULL) OR ("partido_id" IS NULL)))
);


ALTER TABLE "public"."liga_arbitros_asignaciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_clubes" (
    "id" integer NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "nombre" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "escudo_url" "text",
    "contacto_persona" "text",
    "contacto_email" "text",
    "contacto_notas" "text",
    CONSTRAINT "liga_clubes_nombre_check" CHECK (("btrim"("nombre") <> ''::"text"))
);


ALTER TABLE "public"."liga_clubes" OWNER TO "postgres";


ALTER TABLE "public"."liga_clubes" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."liga_clubes_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."liga_ediciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "temporada_id" "uuid" NOT NULL,
    "sets_partido" integer DEFAULT 3 NOT NULL,
    "puntos_set" integer DEFAULT 25 NOT NULL,
    "puntos_set_decisivo" integer DEFAULT 15 NOT NULL,
    "diferencia_minima" integer DEFAULT 2 NOT NULL,
    "duracion_partido_min" integer DEFAULT 60 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "tiempos_muertos_set" integer DEFAULT 2 NOT NULL,
    CONSTRAINT "liga_ediciones_diferencia_minima_check" CHECK ((("diferencia_minima" >= 1) AND ("diferencia_minima" <= 10))),
    CONSTRAINT "liga_ediciones_duracion_partido_check" CHECK ((("duracion_partido_min" >= 10) AND ("duracion_partido_min" <= 300))),
    CONSTRAINT "liga_ediciones_puntos_set_check" CHECK ((("puntos_set" >= 1) AND ("puntos_set" <= 99))),
    CONSTRAINT "liga_ediciones_puntos_set_decisivo_check" CHECK ((("puntos_set_decisivo" >= 1) AND ("puntos_set_decisivo" <= 99))),
    CONSTRAINT "liga_ediciones_sets_partido_check" CHECK (("sets_partido" = ANY (ARRAY[1, 3, 5]))),
    CONSTRAINT "liga_ediciones_tiempos_muertos_set_check" CHECK ((("tiempos_muertos_set" >= 0) AND ("tiempos_muertos_set" <= 5)))
);


ALTER TABLE "public"."liga_ediciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_jornada_equipos" (
    "jornada_id" "uuid" NOT NULL,
    "participante_id" "uuid" NOT NULL
);


ALTER TABLE "public"."liga_jornada_equipos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_jornadas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "numero" integer NOT NULL,
    "fecha" "date" NOT NULL,
    "liga_pabellon_id" "uuid" NOT NULL,
    "partidos_por_equipo" integer NOT NULL,
    "hora_inicio" time without time zone NOT NULL,
    "duracion_min" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_jornadas_duracion_min_check" CHECK ((("duracion_min" >= 10) AND ("duracion_min" <= 300))),
    CONSTRAINT "liga_jornadas_numero_check" CHECK (("numero" >= 1)),
    CONSTRAINT "liga_jornadas_partidos_por_equipo_check" CHECK ((("partidos_por_equipo" >= 1) AND ("partidos_por_equipo" <= 6)))
);


ALTER TABLE "public"."liga_jornadas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_pabellones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_1_id" "uuid",
    "cancha_2_id" "uuid",
    "nombre" "text",
    "direccion" "text",
    "cancha_1_nombre" "text",
    "cancha_2_nombre" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_pabellones_canchas_distintas_check" CHECK ((("cancha_2_id" IS NULL) OR ("cancha_1_id" <> "cancha_2_id"))),
    CONSTRAINT "liga_pabellones_del_club_o_externo_check" CHECK (((("pabellon_id" IS NOT NULL) AND ("cancha_1_id" IS NOT NULL) AND ("nombre" IS NULL) AND ("direccion" IS NULL) AND ("cancha_1_nombre" IS NULL) AND ("cancha_2_nombre" IS NULL)) OR (("pabellon_id" IS NULL) AND ("cancha_1_id" IS NULL) AND ("cancha_2_id" IS NULL) AND ("nombre" IS NOT NULL) AND ("btrim"("nombre") <> ''::"text") AND ("direccion" IS NOT NULL) AND ("btrim"("direccion") <> ''::"text") AND ("cancha_1_nombre" IS NOT NULL) AND ("btrim"("cancha_1_nombre") <> ''::"text") AND ("cancha_2_nombre" IS NOT NULL) AND ("btrim"("cancha_2_nombre") <> ''::"text"))))
);


ALTER TABLE "public"."liga_pabellones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_participantes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "equipo_id" "uuid",
    "nombre" "text",
    "club_nombre" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "liga_club_id" integer NOT NULL,
    CONSTRAINT "liga_participantes_propio_o_externo_check" CHECK (((("equipo_id" IS NOT NULL) AND ("nombre" IS NULL) AND ("club_nombre" IS NULL)) OR (("equipo_id" IS NULL) AND ("nombre" IS NOT NULL) AND ("club_nombre" IS NOT NULL) AND ("btrim"("nombre") <> ''::"text") AND ("btrim"("club_nombre") <> ''::"text"))))
);


ALTER TABLE "public"."liga_participantes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_partidos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "jornada_id" "uuid" NOT NULL,
    "local_id" "uuid" NOT NULL,
    "visitante_id" "uuid" NOT NULL,
    "cancha" smallint NOT NULL,
    "franja" smallint NOT NULL,
    "fecha_hora" timestamp with time zone NOT NULL,
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sets_local" smallint,
    "sets_visitante" smallint,
    "set1_local" smallint,
    "set1_visitante" smallint,
    "set2_local" smallint,
    "set2_visitante" smallint,
    "set3_local" smallint,
    "set3_visitante" smallint,
    "set4_local" smallint,
    "set4_visitante" smallint,
    "set5_local" smallint,
    "set5_visitante" smallint,
    "ausente_id" "uuid",
    "inicio_en" timestamp with time zone,
    "fin_en" timestamp with time zone,
    "arbitro_inicia_id" "uuid",
    "arbitro_finaliza_id" "uuid",
    "set1_inicio_en" timestamp with time zone,
    "set1_fin_en" timestamp with time zone,
    "set2_inicio_en" timestamp with time zone,
    "set2_fin_en" timestamp with time zone,
    "set3_inicio_en" timestamp with time zone,
    "set3_fin_en" timestamp with time zone,
    "set4_inicio_en" timestamp with time zone,
    "set4_fin_en" timestamp with time zone,
    "set5_inicio_en" timestamp with time zone,
    "set5_fin_en" timestamp with time zone,
    CONSTRAINT "liga_partidos_cancha_check" CHECK (("cancha" = ANY (ARRAY[1, 2]))),
    CONSTRAINT "liga_partidos_distintos_check" CHECK (("local_id" <> "visitante_id")),
    CONSTRAINT "liga_partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'en_curso'::"text", 'finalizado'::"text", 'no_jugado'::"text"]))),
    CONSTRAINT "liga_partidos_franja_check" CHECK (("franja" >= 0)),
    CONSTRAINT "liga_partidos_parciales_no_negativos_check" CHECK (((("set1_local" IS NULL) OR ("set1_local" >= 0)) AND (("set1_visitante" IS NULL) OR ("set1_visitante" >= 0)) AND (("set2_local" IS NULL) OR ("set2_local" >= 0)) AND (("set2_visitante" IS NULL) OR ("set2_visitante" >= 0)) AND (("set3_local" IS NULL) OR ("set3_local" >= 0)) AND (("set3_visitante" IS NULL) OR ("set3_visitante" >= 0)) AND (("set4_local" IS NULL) OR ("set4_local" >= 0)) AND (("set4_visitante" IS NULL) OR ("set4_visitante" >= 0)) AND (("set5_local" IS NULL) OR ("set5_local" >= 0)) AND (("set5_visitante" IS NULL) OR ("set5_visitante" >= 0)))),
    CONSTRAINT "liga_partidos_sets_check" CHECK ((("sets_local" IS NULL) = ("sets_visitante" IS NULL)))
);


ALTER TABLE "public"."liga_partidos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_partidos_correcciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "persona_id" "uuid",
    "creada_en" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."liga_partidos_correcciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liga_partidos_puntos" (
    "id" bigint NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "set_numero" smallint NOT NULL,
    "tipo" "text" NOT NULL,
    "puntos_local" smallint NOT NULL,
    "puntos_visitante" smallint NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_puntos_no_negativos_check" CHECK ((("puntos_local" >= 0) AND ("puntos_visitante" >= 0))),
    CONSTRAINT "liga_partidos_puntos_set_numero_check" CHECK ((("set_numero" >= 1) AND ("set_numero" <= 5))),
    CONSTRAINT "liga_partidos_puntos_tipo_check" CHECK (("tipo" = ANY (ARRAY['punto'::"text", 'correccion'::"text", 'manual'::"text"])))
);


ALTER TABLE "public"."liga_partidos_puntos" OWNER TO "postgres";


ALTER TABLE "public"."liga_partidos_puntos" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."liga_partidos_puntos_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."liga_partidos_tiempos_muertos" (
    "id" bigint NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "set_numero" smallint NOT NULL,
    "equipo" "text" NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_tiempos_muertos_equipo_check" CHECK (("equipo" = ANY (ARRAY['local'::"text", 'visitante'::"text"]))),
    CONSTRAINT "liga_partidos_tiempos_muertos_set_numero_check" CHECK ((("set_numero" >= 1) AND ("set_numero" <= 5)))
);


ALTER TABLE "public"."liga_partidos_tiempos_muertos" OWNER TO "postgres";


ALTER TABLE "public"."liga_partidos_tiempos_muertos" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."liga_partidos_tiempos_muertos_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."liga_sorteos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "orden" "uuid"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_sorteos_orden_check" CHECK (("cardinality"("orden") >= 2))
);


ALTER TABLE "public"."liga_sorteos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marcadores_partido" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "marcador_id" "uuid" NOT NULL,
    "clave_edicion" "text",
    "codigo" "text",
    "enlace_seguir" "text",
    "estado" "text" DEFAULT 'sin_empezar'::"text" NOT NULL,
    "ultimo_cambio_en" timestamp with time zone,
    "consultado_en" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "partido_derbi_id" "uuid",
    "sets_local" smallint,
    "sets_visitante" smallint,
    "puntos_sets" "jsonb",
    "inicio" "jsonb",
    "cronologia" "jsonb",
    "recogido_en" timestamp with time zone,
    CONSTRAINT "marcadores_partido_clave_check" CHECK ((("recogido_en" IS NULL) = ("clave_edicion" IS NOT NULL))),
    CONSTRAINT "marcadores_partido_codigo_enlace_check" CHECK ((("codigo" IS NULL) = ("enlace_seguir" IS NULL))),
    CONSTRAINT "marcadores_partido_derbi_check" CHECK (("partido_derbi_id" <> "partido_id")),
    CONSTRAINT "marcadores_partido_estado_check" CHECK (("estado" = ANY (ARRAY['sin_empezar'::"text", 'en_juego'::"text", 'terminado'::"text"]))),
    CONSTRAINT "marcadores_partido_resultado_check" CHECK (((("sets_local" IS NULL) = ("sets_visitante" IS NULL)) AND (("sets_local" IS NULL) OR ("estado" = 'terminado'::"text")))),
    CONSTRAINT "marcadores_partido_sets_local_check" CHECK ((("sets_local" >= 0) AND ("sets_local" <= 20))),
    CONSTRAINT "marcadores_partido_sets_visitante_check" CHECK ((("sets_visitante" >= 0) AND ("sets_visitante" <= 20)))
);


ALTER TABLE "public"."marcadores_partido" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mensajes_equipo" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "entrenador_id" "uuid",
    "titulo" "text" NOT NULL,
    "contenido" "text" NOT NULL,
    "publicado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expira_en" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mensajes_equipo_vigencia_check" CHECK ((("expira_en" IS NULL) OR ("expira_en" > "publicado_en")))
);


ALTER TABLE "public"."mensajes_equipo" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mensajes_equipo_destinatarios" (
    "equipo_id" "uuid" NOT NULL,
    "mensaje_id" "uuid" NOT NULL
);


ALTER TABLE "public"."mensajes_equipo_destinatarios" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mensajes_equipo_lecturas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "mensaje_id" "uuid" NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "leido_en" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."mensajes_equipo_lecturas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."operaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "estado" "text" DEFAULT 'abierta'::"text" NOT NULL,
    "prioridad" "text",
    "area_responsable" "text" NOT NULL,
    "responsable_id" "uuid",
    "creador_id" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resuelta_en" timestamp with time zone,
    "resuelta_por" "uuid",
    "descripcion" "text",
    "persona_id" "uuid",
    "equipo_id" "uuid",
    "sesion_id" "uuid",
    "partido_id" "uuid",
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    CONSTRAINT "operacion_incidencia_max_un_origen" CHECK ((("tipo" <> 'incidencia'::"text") OR (NOT (("sesion_id" IS NOT NULL) AND ("partido_id" IS NOT NULL))))),
    CONSTRAINT "operacion_incidencia_tiene_ubicacion" CHECK ((("tipo" <> 'incidencia'::"text") OR (("sesion_id" IS NOT NULL) OR ("partido_id" IS NOT NULL) OR ("pabellon_id" IS NOT NULL) OR ("cancha_id" IS NOT NULL)))),
    CONSTRAINT "operaciones_area_responsable_check" CHECK (("area_responsable" = ANY (ARRAY['Dirección'::"text", 'Dirección Técnica'::"text", 'Administración'::"text", 'Tesorería'::"text", 'Material'::"text", 'Comunicación'::"text", 'Mantenimiento'::"text"]))),
    CONSTRAINT "operaciones_estado_check" CHECK (("estado" = ANY (ARRAY['abierta'::"text", 'resuelta'::"text"]))),
    CONSTRAINT "operaciones_prioridad_check" CHECK ((("prioridad" IS NULL) OR ("prioridad" = ANY (ARRAY['Alta'::"text", 'Media'::"text", 'Baja'::"text"])))),
    CONSTRAINT "operaciones_tipo_check" CHECK (("tipo" = ANY (ARRAY['incidencia'::"text", 'tarea'::"text", 'alerta'::"text", 'solicitud'::"text"])))
);


ALTER TABLE "public"."operaciones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."operaciones_resumen_temporada" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "temporada_id" "uuid",
    "tipo" "text" NOT NULL,
    "area_responsable" "text" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    "resueltas" integer NOT NULL,
    "segundos_resolucion" bigint NOT NULL,
    "balones_faltantes" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "operaciones_resumen_temporada_balones_faltantes_check" CHECK (("balones_faltantes" >= 0)),
    CONSTRAINT "operaciones_resumen_temporada_resueltas_check" CHECK (("resueltas" > 0)),
    CONSTRAINT "operaciones_resumen_temporada_segundos_resolucion_check" CHECK (("segundos_resolucion" >= 0)),
    CONSTRAINT "operaciones_resumen_temporada_tipo_check" CHECK (("tipo" = ANY (ARRAY['incidencia'::"text", 'tarea'::"text", 'solicitud'::"text"])))
);


ALTER TABLE "public"."operaciones_resumen_temporada" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pabellon_checklist_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "pabellon_id" "uuid" NOT NULL,
    "texto" "text" NOT NULL,
    "requiere_foto" boolean DEFAULT false NOT NULL,
    "orden" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "pabellon_checklist_items_texto_longitud" CHECK ((("char_length"("btrim"("texto")) >= 1) AND ("char_length"("btrim"("texto")) <= 120)))
);


ALTER TABLE "public"."pabellon_checklist_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pabellones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "direccion" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "disponible" boolean DEFAULT true NOT NULL,
    "cierre_fecha_fin" "date",
    "cerrado_en" timestamp with time zone,
    "cerrado_por" "uuid",
    "sede_partidos" boolean DEFAULT false NOT NULL,
    "proveedor_direccion_id" "uuid",
    "pabellon_externo_id" "text",
    "tipo" "text" DEFAULT 'pabellon'::"text" NOT NULL,
    "descripcion" "text",
    "imagen_url" "text",
    CONSTRAINT "pabellones_descripcion_longitud" CHECK ((("descripcion" IS NULL) OR ("char_length"("descripcion") <= 500))),
    CONSTRAINT "pabellones_disponible_sin_cierre" CHECK (((("disponible" = true) AND ("cierre_fecha_fin" IS NULL) AND ("cerrado_en" IS NULL) AND ("cerrado_por" IS NULL)) OR ("disponible" = false))),
    CONSTRAINT "pabellones_sede_partidos_requiere_direccion" CHECK ((("sede_partidos" = false) OR ("direccion" IS NOT NULL))),
    CONSTRAINT "pabellones_tipo_valido" CHECK (("tipo" = ANY (ARRAY['pabellon'::"text", 'exterior'::"text"])))
);


ALTER TABLE "public"."pabellones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."partidos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rival" "text" NOT NULL,
    "entrenador_id" "uuid",
    "balones_entregados" integer,
    "todos_devueltos" boolean,
    "balones_no_devueltos" integer DEFAULT 0 NOT NULL,
    "estado" "text" DEFAULT 'pendiente_programacion'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "tipo_balon" "text" DEFAULT 'v4000'::"text" NOT NULL,
    "evento_id" "uuid" NOT NULL,
    "es_local" boolean NOT NULL,
    "lugar" "text",
    "jornada" "text",
    "competicion" "text",
    "competicion_id" "uuid",
    "external_id" "text",
    "origen" "text" DEFAULT 'manual'::"text" NOT NULL,
    "direccion" "text",
    "sets_favor" integer,
    "sets_contra" integer,
    "club_id_externo" "text",
    "rival_club_id_externo" "text",
    "set1_favor" integer,
    "set1_contra" integer,
    "set2_favor" integer,
    "set2_contra" integer,
    "set3_favor" integer,
    "set3_contra" integer,
    "set4_favor" integer,
    "set4_contra" integer,
    "set5_favor" integer,
    "set5_contra" integer,
    "entrenador_real_id" "uuid",
    "convocatoria_generada_en" timestamp with time zone,
    "convocatoria_generada_por" "uuid",
    "fecha_por_confirmar" boolean DEFAULT false NOT NULL,
    "resultado_manual" boolean DEFAULT false NOT NULL,
    "posicion_propia" integer,
    "posicion_rival" integer,
    "canchas_manual" boolean DEFAULT false NOT NULL,
    "acta_url" "text",
    "cierre_material_en" timestamp with time zone,
    "acta_liga" "jsonb",
    CONSTRAINT "partidos_balones_no_negativos_check" CHECK (((("balones_entregados" IS NULL) OR ("balones_entregados" >= 0)) AND ("balones_no_devueltos" >= 0))),
    CONSTRAINT "partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente_programacion'::"text", 'confirmado'::"text", 'finalizado'::"text", 'solicitud_aplazamiento'::"text", 'aplazado'::"text", 'cancelado'::"text"]))),
    CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text"]))),
    CONSTRAINT "partidos_posicion_propia_check" CHECK (("posicion_propia" > 0)),
    CONSTRAINT "partidos_posicion_rival_check" CHECK (("posicion_rival" > 0)),
    CONSTRAINT "partidos_sets_no_negativos_check" CHECK (((("sets_favor" IS NULL) OR ("sets_favor" >= 0)) AND (("sets_contra" IS NULL) OR ("sets_contra" >= 0)) AND (("set1_favor" IS NULL) OR ("set1_favor" >= 0)) AND (("set1_contra" IS NULL) OR ("set1_contra" >= 0)) AND (("set2_favor" IS NULL) OR ("set2_favor" >= 0)) AND (("set2_contra" IS NULL) OR ("set2_contra" >= 0)) AND (("set3_favor" IS NULL) OR ("set3_favor" >= 0)) AND (("set3_contra" IS NULL) OR ("set3_contra" >= 0)) AND (("set4_favor" IS NULL) OR ("set4_favor" >= 0)) AND (("set4_contra" IS NULL) OR ("set4_contra" >= 0)) AND (("set5_favor" IS NULL) OR ("set5_favor" >= 0)) AND (("set5_contra" IS NULL) OR ("set5_contra" >= 0)))),
    CONSTRAINT "partidos_tipo_balon_check" CHECK (("tipo_balon" = ANY (ARRAY['v4000'::"text", 'v5000'::"text"])))
);


ALTER TABLE "public"."partidos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."partidos_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "competicion_id" "uuid" NOT NULL,
    "external_id" "text" NOT NULL,
    "jornada" "text",
    "fecha_hora" timestamp with time zone NOT NULL,
    "fecha_por_confirmar" boolean DEFAULT false NOT NULL,
    "local_nombre" "text" NOT NULL,
    "local_club_id_externo" "text",
    "visitante_nombre" "text" NOT NULL,
    "visitante_club_id_externo" "text",
    "estado" "text" NOT NULL,
    "sets_local" integer,
    "sets_visitante" integer,
    "detalle_sets" "jsonb",
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."partidos_competicion" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."personas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "fecha_nacimiento" "date",
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "telefono" "text",
    "email" "text",
    "direccion" "text",
    "fecha_nacimiento_solo_anio" boolean DEFAULT false NOT NULL,
    "fecha_baja" "date",
    "suprimida_en" timestamp with time zone,
    "mayor_de_14_sin_fecha" boolean DEFAULT false NOT NULL,
    "nombre_pila" "text" NOT NULL,
    "primer_apellido" "text" NOT NULL,
    "segundo_apellido" "text",
    "nombre" "text" GENERATED ALWAYS AS ((("nombre_pila" || COALESCE((' '::"text" || NULLIF("primer_apellido", ''::"text")), ''::"text")) || COALESCE((' '::"text" || NULLIF("segundo_apellido", ''::"text")), ''::"text"))) STORED,
    CONSTRAINT "personas_mayor_de_14_sin_fecha_chk" CHECK (((NOT "mayor_de_14_sin_fecha") OR ("fecha_nacimiento" IS NULL))),
    CONSTRAINT "personas_suprimida_con_baja_chk" CHECK ((("suprimida_en" IS NULL) OR ("fecha_baja" IS NOT NULL)))
);


ALTER TABLE "public"."personas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."usuarios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text",
    "activo" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "ultimo_login_en" timestamp with time zone,
    "username" "text" NOT NULL,
    "debe_cambiar_contrasena" boolean DEFAULT false NOT NULL,
    CONSTRAINT "usuarios_email_o_username_chk" CHECK ((("email" IS NOT NULL) OR ("username" IS NOT NULL))),
    CONSTRAINT "usuarios_username_minusculas_chk" CHECK (("username" = "lower"("username")))
);


ALTER TABLE "public"."usuarios" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."partidos_detalle" WITH ("security_invoker"='true') AS
 SELECT "p"."id",
    "p"."evento_id",
    "p"."estado",
    "p"."rival",
    "p"."es_local",
    "p"."lugar",
    "p"."direccion",
    "p"."jornada",
    "p"."competicion_id",
    "p"."origen",
    "p"."fecha_por_confirmar",
    "p"."entrenador_id",
    "p"."entrenador_real_id",
    "e"."equipo_id",
    "e"."fecha_hora",
    "e"."duracion_minutos",
    "e"."cancha_id",
    "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id") AS "pabellon_id",
    "eq"."nombre" AS "equipo_nombre",
    "eq"."categoria" AS "equipo_categoria",
    "eq"."temporada_id",
    "ca"."nombre" AS "cancha_nombre",
    "pa"."nombre" AS "pabellon_nombre",
    "pa"."direccion" AS "pabellon_direccion",
    "per"."nombre" AS "entrenador_nombre"
   FROM (((((("public"."partidos" "p"
     JOIN "public"."eventos" "e" ON (("e"."id" = "p"."evento_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
     LEFT JOIN "public"."canchas" "ca" ON (("ca"."id" = "e"."cancha_id")))
     LEFT JOIN "public"."pabellones" "pa" ON (("pa"."id" = "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id"))))
     LEFT JOIN "public"."usuarios" "u" ON (("u"."id" = COALESCE("p"."entrenador_real_id", "p"."entrenador_id"))))
     LEFT JOIN "public"."personas" "per" ON (("per"."id" = "u"."persona_id")));


ALTER VIEW "public"."partidos_detalle" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."patrocinadores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "nombre" "text" NOT NULL,
    "logo_url" "text" NOT NULL,
    "web" "text" NOT NULL,
    "descripcion" "text",
    "direccion" "text",
    "persona_contacto" "text",
    "email" "text",
    "telefono" "text",
    "destino_logo" "text" DEFAULT 'web'::"text" NOT NULL,
    "accion_contacto" "text" DEFAULT 'web'::"text" NOT NULL,
    "activo" boolean DEFAULT true NOT NULL,
    "orden" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "patrocinadores_accion_con_dato" CHECK (((("accion_contacto" <> 'email'::"text") OR ("email" IS NOT NULL)) AND (("accion_contacto" <> 'telefono'::"text") OR ("telefono" IS NOT NULL)))),
    CONSTRAINT "patrocinadores_accion_contacto_check" CHECK (("accion_contacto" = ANY (ARRAY['web'::"text", 'email'::"text", 'telefono'::"text", 'ninguna'::"text"]))),
    CONSTRAINT "patrocinadores_destino_logo_check" CHECK (("destino_logo" = ANY (ARRAY['web'::"text", 'ninguno'::"text"]))),
    CONSTRAINT "patrocinadores_nombre_no_vacio" CHECK (("btrim"("nombre") <> ''::"text"))
);


ALTER TABLE "public"."patrocinadores" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."persona_roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "rol" "text" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'arbitro'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])))
);


ALTER TABLE "public"."persona_roles" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."personas_completas" AS
 SELECT "id",
    "club_id",
    "created_at",
    "nombre_pila",
    "primer_apellido",
    "segundo_apellido",
    "nombre",
    "fecha_baja",
    "suprimida_en",
    "fecha_nacimiento",
    "fecha_nacimiento_solo_anio",
    "mayor_de_14_sin_fecha",
    "telefono",
    "email",
    "direccion"
   FROM "public"."personas" "p"
  WHERE (( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") OR "public"."persona_propia_o_a_cargo"("id"))));


ALTER VIEW "public"."personas_completas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pgmigrations" (
    "id" integer NOT NULL,
    "name" character varying(255) NOT NULL,
    "run_on" timestamp without time zone NOT NULL
);


ALTER TABLE "public"."pgmigrations" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."pgmigrations_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."pgmigrations_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."pgmigrations_id_seq" OWNED BY "public"."pgmigrations"."id";



CREATE TABLE IF NOT EXISTS "public"."proveedores_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "nombre" "text" NOT NULL,
    "tipo" "text" NOT NULL,
    "adaptador" "text" NOT NULL,
    "activo" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "descripcion" "text",
    "logo_url" "text",
    "ofrece_acta" boolean DEFAULT false NOT NULL,
    "color_primario" "text",
    "color_secundario" "text",
    CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text", 'liga'::"text", 'clupik'::"text"]))),
    CONSTRAINT "proveedores_competicion_code_clupik_check" CHECK ((("adaptador" <> 'clupik'::"text") OR ("code" ~ '^clupik-[a-z0-9-]{1,40}$'::"text"))),
    CONSTRAINT "proveedores_competicion_color_primario_check" CHECK (("color_primario" ~ '^#[0-9A-F]{6}$'::"text")),
    CONSTRAINT "proveedores_competicion_color_secundario_check" CHECK (("color_secundario" ~ '^#[0-9A-F]{6}$'::"text")),
    CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text", 'liga'::"text", 'ads'::"text"])))
);


ALTER TABLE "public"."proveedores_competicion" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sesiones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "entrenador_asignado_id" "uuid",
    "entrenador_real_id" "uuid",
    "modificada" boolean DEFAULT false NOT NULL,
    "balones_recibidos" integer,
    "balones_perdidos" integer DEFAULT 0 NOT NULL,
    "observaciones" "text",
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "balones_recibidos_confirmado" boolean DEFAULT false NOT NULL,
    "nota_horario_real" "text",
    "tipo_balon" "text" DEFAULT 'v4000'::"text" NOT NULL,
    "evento_id" "uuid" NOT NULL,
    CONSTRAINT "sesiones_balones_no_negativos_check" CHECK (((("balones_recibidos" IS NULL) OR ("balones_recibidos" >= 0)) AND ("balones_perdidos" >= 0))),
    CONSTRAINT "sesiones_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'en_curso'::"text", 'finalizada'::"text", 'cancelada'::"text"]))),
    CONSTRAINT "sesiones_tipo_balon_check" CHECK (("tipo_balon" = ANY (ARRAY['v4000'::"text", 'v5000'::"text"])))
);


ALTER TABLE "public"."sesiones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sesiones_autenticacion" (
    "token_hash" "text" NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expira_en" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."sesiones_autenticacion" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."sesiones_detalle" WITH ("security_invoker"='true') AS
 SELECT "s"."id",
    "s"."evento_id",
    "s"."estado",
    "s"."entrenador_asignado_id",
    "s"."entrenador_real_id",
    "s"."balones_recibidos",
    "s"."balones_perdidos",
    "s"."tipo_balon",
    "e"."equipo_id",
    "e"."fecha_hora",
    "e"."duracion_minutos",
    "e"."estado" AS "evento_estado",
    "e"."motivo_cancelacion",
    "e"."horario_planificado_id",
    "e"."cancha_id",
    "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id") AS "pabellon_id",
    "eq"."nombre" AS "equipo_nombre",
    "eq"."categoria" AS "equipo_categoria",
    "eq"."temporada_id",
    "ca"."nombre" AS "cancha_nombre",
    "pa"."nombre" AS "pabellon_nombre",
    "per"."nombre" AS "entrenador_nombre"
   FROM (((((("public"."sesiones" "s"
     JOIN "public"."eventos" "e" ON (("e"."id" = "s"."evento_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
     LEFT JOIN "public"."canchas" "ca" ON (("ca"."id" = "e"."cancha_id")))
     LEFT JOIN "public"."pabellones" "pa" ON (("pa"."id" = "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id"))))
     LEFT JOIN "public"."usuarios" "u" ON (("u"."id" = COALESCE("s"."entrenador_real_id", "s"."entrenador_asignado_id"))))
     LEFT JOIN "public"."personas" "per" ON (("per"."id" = "u"."persona_id")));


ALTER VIEW "public"."sesiones_detalle" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."temporada_organizadores" (
    "temporada_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "configuracion" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "temporada_organizadores_configuracion_objeto" CHECK (("jsonb_typeof"("configuracion") = 'object'::"text"))
);


ALTER TABLE "public"."temporada_organizadores" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."temporadas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "fecha_inicio" "date" NOT NULL,
    "fecha_fin" "date" NOT NULL,
    "activa" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cerrada" boolean DEFAULT false NOT NULL,
    "cerrada_en" timestamp with time zone,
    "cerrada_por" "uuid",
    CONSTRAINT "temporadas_cerrada_con_auditoria" CHECK (((("cerrada" = false) AND ("cerrada_en" IS NULL) AND ("cerrada_por" IS NULL)) OR ("cerrada" = true)))
);


ALTER TABLE "public"."temporadas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."textos_legales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "tipo" "text" NOT NULL,
    "version" integer NOT NULL,
    "contenido" "text" NOT NULL,
    "hash" "text" NOT NULL,
    "vigente_desde" timestamp with time zone DEFAULT "now"() NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "textos_legales_tipo_check" CHECK (("tipo" = ANY (ARRAY['privacidad'::"text"]))),
    CONSTRAINT "textos_legales_version_check" CHECK (("version" > 0))
);


ALTER TABLE "public"."textos_legales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tokens_credencial" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "tipo" "text" NOT NULL,
    "token_hash" "text" NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expira_en" timestamp with time zone NOT NULL,
    "usado_en" timestamp with time zone,
    "email_nuevo" "text",
    CONSTRAINT "tokens_credencial_email_nuevo_chk" CHECK ((("tipo" = ANY (ARRAY['cambio_email'::"text", 'aprobacion_cambio_email'::"text"])) = ("email_nuevo" IS NOT NULL))),
    CONSTRAINT "tokens_credencial_tipo_check" CHECK (("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text", 'aprobacion_cambio_email'::"text", 'segundo_factor'::"text"])))
);


ALTER TABLE "public"."tokens_credencial" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."usuarios_completos" AS
 SELECT "id",
    "email",
    "activo",
    "created_at",
    "persona_id",
    "ultimo_login_en",
    "username",
    "debe_cambiar_contrasena"
   FROM "public"."usuarios" "u"
  WHERE (( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND "public"."persona_es_de_mi_club"("persona_id")));


ALTER VIEW "public"."usuarios_completos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."visitas_web_publica" (
    "pagina" "text" NOT NULL,
    "dia" "date" NOT NULL,
    "total" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "visitas_web_publica_pagina_check" CHECK (("pagina" = ANY (ARRAY['partidos'::"text", 'clasificacion'::"text"]))),
    CONSTRAINT "visitas_web_publica_total_check" CHECK (("total" >= 1))
);


ALTER TABLE "public"."visitas_web_publica" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_clasificaciones" AS
 SELECT "eq"."club_id",
    "c"."equipo_id",
    "c"."id" AS "competicion_id",
    "c"."nombre" AS "competicion_nombre",
    "c"."categoria" AS "competicion_categoria",
    "c"."genero" AS "competicion_genero",
    "c"."division" AS "competicion_division",
    "c"."grupo" AS "competicion_grupo",
    "c"."tipo_competicion",
    "pc"."code" AS "proveedor_code",
    "cf"."equipo_nombre",
    "cf"."equipo_id" AS "fila_equipo_id",
    "cf"."posicion",
    "cf"."puntos",
    "cf"."partidos_jugados",
    "cf"."partidos_ganados",
    "cf"."partidos_perdidos",
    "cf"."club_id_externo",
    "cf"."partidos_ganados_3",
    "cf"."partidos_ganados_2",
    "cf"."partidos_perdidos_1",
    "cf"."partidos_perdidos_0",
    "cf"."sets_favor",
    "cf"."sets_contra",
    "cf"."puntos_favor",
    "cf"."puntos_contra",
    "c"."fecha_fin" AS "competicion_fecha_fin",
    "c"."created_at" AS "competicion_creada_en"
   FROM (((("public"."competiciones" "c"
     JOIN "public"."proveedores_competicion" "pc" ON (("pc"."id" = "c"."proveedor_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "c"."equipo_id")))
     JOIN "public"."temporadas" "t" ON ((("t"."id" = "eq"."temporada_id") AND "t"."activa")))
     JOIN "public"."clasificaciones" "cf" ON (("cf"."competicion_id" = "c"."id")));


ALTER VIEW "public"."web_publica_clasificaciones" OWNER TO "postgres";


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


ALTER VIEW "public"."web_publica_club" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_equipos" AS
 SELECT "eq"."club_id",
    "eq"."id",
    "eq"."nombre"
   FROM ("public"."equipos" "eq"
     JOIN "public"."temporadas" "t" ON ((("t"."id" = "eq"."temporada_id") AND "t"."activa")));


ALTER VIEW "public"."web_publica_equipos" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_escudos" AS
 SELECT "proveedor_code",
    "club_id_externo",
    "url"
   FROM "public"."escudos_clubes"
  WHERE ("url" IS NOT NULL);


ALTER VIEW "public"."web_publica_escudos" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_partidos" AS
 SELECT "eq"."club_id",
    "p"."id",
    "p"."evento_id",
    "p"."rival",
    "p"."es_local",
    "p"."lugar",
    "p"."direccion",
    "p"."estado",
    "p"."jornada",
    "p"."origen",
    "p"."club_id_externo",
    "p"."rival_club_id_externo",
    "p"."fecha_por_confirmar",
    "p"."sets_favor",
    "p"."sets_contra",
    "p"."set1_favor",
    "p"."set1_contra",
    "p"."set2_favor",
    "p"."set2_contra",
    "p"."set3_favor",
    "p"."set3_contra",
    "p"."set4_favor",
    "p"."set4_contra",
    "p"."set5_favor",
    "p"."set5_contra",
    "e"."fecha_hora",
    "e"."duracion_minutos",
    "eq"."id" AS "equipo_id",
    "eq"."nombre" AS "equipo_nombre",
    "eq"."tipo_liga",
    "eq"."categoria",
    "p"."competicion" AS "competicion_libre",
    ("c"."id" IS NOT NULL) AS "tiene_competicion",
    "c"."nombre" AS "competicion_nombre",
    "c"."categoria" AS "competicion_categoria",
    "c"."genero" AS "competicion_genero",
    "c"."division" AS "competicion_division",
    "c"."grupo" AS "competicion_grupo",
    "c"."tipo_competicion",
    "pc"."code" AS "proveedor_code",
    "ca"."nombre" AS "cancha_nombre",
    "pa"."nombre" AS "pabellon_nombre",
    "pa"."direccion" AS "pabellon_direccion",
    "p"."competicion_id",
    "p"."resultado_manual",
    "p"."posicion_propia",
    "p"."posicion_rival",
        CASE
            WHEN ("pc"."ofrece_acta" AND ("p"."estado" = 'finalizado'::"text")) THEN "p"."acta_url"
            ELSE NULL::"text"
        END AS "acta_url",
        CASE
            WHEN ("p"."estado" = 'finalizado'::"text") THEN ((("p"."acta_liga" - 'arbitroInicia'::"text") - 'arbitroFinaliza'::"text") - 'correcciones'::"text")
            ELSE NULL::"jsonb"
        END AS "acta_liga"
   FROM ((((((("public"."partidos" "p"
     JOIN "public"."eventos" "e" ON (("e"."id" = "p"."evento_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
     JOIN "public"."temporadas" "t" ON ((("t"."id" = "eq"."temporada_id") AND "t"."activa")))
     LEFT JOIN "public"."competiciones" "c" ON (("c"."id" = "p"."competicion_id")))
     LEFT JOIN "public"."proveedores_competicion" "pc" ON (("pc"."id" = "c"."proveedor_id")))
     LEFT JOIN "public"."canchas" "ca" ON (("ca"."id" = "e"."cancha_id")))
     LEFT JOIN "public"."pabellones" "pa" ON (("pa"."id" = "ca"."pabellon_id")));


ALTER VIEW "public"."web_publica_partidos" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_partidos_competicion" AS
 SELECT "eq"."club_id",
    "c"."id" AS "competicion_id",
    "pc"."code" AS "proveedor_code",
    "pp"."external_id",
    "pp"."jornada",
    "pp"."fecha_hora",
    "pp"."fecha_por_confirmar",
    "pp"."local_nombre",
    "pp"."local_club_id_externo",
    "pp"."visitante_nombre",
    "pp"."visitante_club_id_externo",
    "pp"."estado",
    "pp"."sets_local",
    "pp"."sets_visitante",
    "pp"."detalle_sets",
    ( SELECT "p"."id"
           FROM "public"."partidos" "p"
          WHERE (("p"."competicion_id" = "pp"."competicion_id") AND ("p"."external_id" = "pp"."external_id"))) AS "partido_id"
   FROM (((("public"."partidos_competicion" "pp"
     JOIN "public"."competiciones" "c" ON (("c"."id" = "pp"."competicion_id")))
     JOIN "public"."proveedores_competicion" "pc" ON (("pc"."id" = "c"."proveedor_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "c"."equipo_id")))
     JOIN "public"."temporadas" "t" ON ((("t"."id" = "eq"."temporada_id") AND "t"."activa")));


ALTER VIEW "public"."web_publica_partidos_competicion" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."web_publica_patrocinadores" AS
 SELECT "id",
    "club_id",
    "nombre",
    "logo_url",
    "web",
    "destino_logo",
    "orden"
   FROM "public"."patrocinadores" "p"
  WHERE "activo";


ALTER VIEW "public"."web_publica_patrocinadores" OWNER TO "postgres";


ALTER TABLE ONLY "public"."pgmigrations" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."pgmigrations_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_evento_deportista_unico" UNIQUE ("evento_id", "deportista_id");



ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."auditoria_datos_personales"
    ADD CONSTRAINT "auditoria_datos_personales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."canchas_balones"
    ADD CONSTRAINT "canchas_balones_pkey" PRIMARY KEY ("cancha_id", "tipo_balon");



ALTER TABLE ONLY "public"."canchas"
    ADD CONSTRAINT "canchas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalogo_competiciones_proveedor"
    ADD CONSTRAINT "catalogo_competiciones_proveedor_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalogo_competiciones_proveedor"
    ADD CONSTRAINT "catalogo_competiciones_proveedor_unico" UNIQUE ("proveedor_id", "temporada_externa", "external_id");



ALTER TABLE ONLY "public"."cierres_pabellon_items"
    ADD CONSTRAINT "cierres_pabellon_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_un_cierre_por_dia" UNIQUE ("pabellon_id", "fecha");



ALTER TABLE ONLY "public"."clasificaciones"
    ADD CONSTRAINT "clasificaciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."clubes"
    ADD CONSTRAINT "clubes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_equipo_proveedor_external_key" UNIQUE ("equipo_id", "proveedor_id", "external_id");



ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_club_codigo_key" UNIQUE ("club_id", "codigo");



ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_pkey" PRIMARY KEY ("partido_id", "deportista_id");



ALTER TABLE ONLY "public"."credenciales_usuario"
    ADD CONSTRAINT "credenciales_usuario_pkey" PRIMARY KEY ("usuario_id");



ALTER TABLE ONLY "public"."datos_bloqueados_persona"
    ADD CONSTRAINT "datos_bloqueados_persona_pkey" PRIMARY KEY ("persona_id");



ALTER TABLE ONLY "public"."datos_federativos_persona"
    ADD CONSTRAINT "datos_federativos_persona_pkey" PRIMARY KEY ("persona_id");



ALTER TABLE ONLY "public"."equipo_deportista_posiciones"
    ADD CONSTRAINT "equipo_deportista_posiciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."equipo_deportistas"
    ADD CONSTRAINT "equipo_deportistas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_nombre_unico" UNIQUE ("nombre");



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."escudos_clubes"
    ADD CONSTRAINT "escudos_clubes_pkey" PRIMARY KEY ("proveedor_code", "club_id_externo");



ALTER TABLE ONLY "public"."evento_canchas"
    ADD CONSTRAINT "evento_canchas_pkey" PRIMARY KEY ("evento_id", "cancha_id");



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_horario_fecha_unica" UNIQUE ("horario_planificado_id", "fecha_hora");



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."familia_tutores"
    ADD CONSTRAINT "familia_tutores_familia_persona_unico" UNIQUE ("familia_id", "persona_id");



ALTER TABLE ONLY "public"."familia_tutores"
    ADD CONSTRAINT "familia_tutores_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."familiares_deportista"
    ADD CONSTRAINT "familiares_deportista_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."familias"
    ADD CONSTRAINT "familias_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_balones"
    ADD CONSTRAINT "historial_balones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_cierres_automaticos"
    ADD CONSTRAINT "historial_cierres_automaticos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_intentos_acceso_bloqueado"
    ADD CONSTRAINT "historial_intentos_acceso_bloqueado_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_operaciones_responsable"
    ADD CONSTRAINT "historial_operaciones_responsable_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."historial_sincronizaciones_competicion"
    ADD CONSTRAINT "historial_sincronizaciones_competicion_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."horarios_ocurrencias_canceladas"
    ADD CONSTRAINT "horarios_ocurrencias_canceladas_pkey" PRIMARY KEY ("horario_planificado_id", "fecha");



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_operacion_id_key" UNIQUE ("operacion_id");



ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."intentos_acceso"
    ADD CONSTRAINT "intentos_acceso_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_clubes"
    ADD CONSTRAINT "liga_clubes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_ediciones"
    ADD CONSTRAINT "liga_ediciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_ediciones"
    ADD CONSTRAINT "liga_ediciones_proveedor_temporada_key" UNIQUE ("proveedor_id", "temporada_id");



ALTER TABLE ONLY "public"."liga_jornada_equipos"
    ADD CONSTRAINT "liga_jornada_equipos_pkey" PRIMARY KEY ("jornada_id", "participante_id");



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_edicion_numero_key" UNIQUE ("edicion_id", "numero");



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_id_edicion_key" UNIQUE ("id", "edicion_id");



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_partidos_correcciones"
    ADD CONSTRAINT "liga_partidos_correcciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_id_edicion_key" UNIQUE ("id", "edicion_id");



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_partidos_puntos"
    ADD CONSTRAINT "liga_partidos_puntos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_partidos_tiempos_muertos"
    ADD CONSTRAINT "liga_partidos_tiempos_muertos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liga_sorteos"
    ADD CONSTRAINT "liga_sorteos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marcadores_partido"
    ADD CONSTRAINT "marcadores_partido_marcador_id_key" UNIQUE ("marcador_id");



ALTER TABLE ONLY "public"."marcadores_partido"
    ADD CONSTRAINT "marcadores_partido_partido_id_key" UNIQUE ("partido_id");



ALTER TABLE ONLY "public"."marcadores_partido"
    ADD CONSTRAINT "marcadores_partido_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."mensajes_equipo_destinatarios"
    ADD CONSTRAINT "mensajes_equipo_destinatarios_pkey" PRIMARY KEY ("equipo_id");



ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_mensaje_usuario_unico" UNIQUE ("mensaje_id", "usuario_id");



ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."mensajes_equipo"
    ADD CONSTRAINT "mensajes_equipo_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_clave" UNIQUE NULLS NOT DISTINCT ("temporada_id", "tipo", "area_responsable", "pabellon_id", "cancha_id");



ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pabellon_checklist_items"
    ADD CONSTRAINT "pabellon_checklist_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pabellones"
    ADD CONSTRAINT "pabellones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."partidos_competicion"
    ADD CONSTRAINT "partidos_competicion_competicion_external_key" UNIQUE ("competicion_id", "external_id");



ALTER TABLE ONLY "public"."partidos_competicion"
    ADD CONSTRAINT "partidos_competicion_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_evento_id_key" UNIQUE ("evento_id");



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."patrocinadores"
    ADD CONSTRAINT "patrocinadores_orden_unico" UNIQUE ("club_id", "orden") DEFERRABLE INITIALLY DEFERRED;



ALTER TABLE ONLY "public"."patrocinadores"
    ADD CONSTRAINT "patrocinadores_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_persona_rol_club_unico" UNIQUE ("persona_id", "rol", "club_id");



ALTER TABLE ONLY "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."personas"
    ADD CONSTRAINT "personas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pgmigrations"
    ADD CONSTRAINT "pgmigrations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sesiones_autenticacion"
    ADD CONSTRAINT "sesiones_autenticacion_pkey" PRIMARY KEY ("token_hash");



ALTER TABLE ONLY "public"."sesiones"
    ADD CONSTRAINT "sesiones_evento_id_unica" UNIQUE ("evento_id");



ALTER TABLE ONLY "public"."sesiones"
    ADD CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."temporada_organizadores"
    ADD CONSTRAINT "temporada_organizadores_pkey" PRIMARY KEY ("temporada_id", "proveedor_id");



ALTER TABLE ONLY "public"."temporadas"
    ADD CONSTRAINT "temporadas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."textos_legales"
    ADD CONSTRAINT "textos_legales_club_tipo_version_key" UNIQUE ("club_id", "tipo", "version");



ALTER TABLE ONLY "public"."textos_legales"
    ADD CONSTRAINT "textos_legales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tokens_credencial"
    ADD CONSTRAINT "tokens_credencial_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tokens_credencial"
    ADD CONSTRAINT "tokens_credencial_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."usuarios"
    ADD CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."visitas_web_publica"
    ADD CONSTRAINT "visitas_web_publica_pkey" PRIMARY KEY ("pagina", "dia");



CREATE UNIQUE INDEX "aceptaciones_textos_legales_unico" ON "public"."aceptaciones_textos_legales" USING "btree" ("usuario_id", "texto_legal_id", "tipo", COALESCE("en_nombre_de_persona_id", '00000000-0000-0000-0000-000000000000'::"uuid"));



CREATE INDEX "auditoria_datos_personales_club_idx" ON "public"."auditoria_datos_personales" USING "btree" ("club_id", "creado_en");



CREATE INDEX "auditoria_datos_personales_persona_idx" ON "public"."auditoria_datos_personales" USING "btree" ("persona_id", "creado_en");



CREATE INDEX "cierres_pabellon_asignado_pendiente_idx" ON "public"."cierres_pabellon" USING "btree" ("asignado_a") WHERE ("estado" = 'pendiente'::"text");



CREATE INDEX "cierres_pabellon_items_cierre_id_idx" ON "public"."cierres_pabellon_items" USING "btree" ("cierre_id");



CREATE UNIQUE INDEX "credenciales_usuario_google_id_unico" ON "public"."credenciales_usuario" USING "btree" ("google_id") WHERE ("google_id" IS NOT NULL);



CREATE UNIQUE INDEX "equipo_deportista_posiciones_sin_repetir" ON "public"."equipo_deportista_posiciones" USING "btree" ("equipo_deportista_id", "posicion");



CREATE UNIQUE INDEX "equipo_deportista_posiciones_una_principal" ON "public"."equipo_deportista_posiciones" USING "btree" ("equipo_deportista_id") WHERE ("es_principal" = true);



CREATE UNIQUE INDEX "equipo_deportistas_una_alta_activa" ON "public"."equipo_deportistas" USING "btree" ("persona_id", "equipo_id") WHERE ("fecha_baja" IS NULL);



CREATE UNIQUE INDEX "equipo_deportistas_una_capitania_activa" ON "public"."equipo_deportistas" USING "btree" ("equipo_id", "capitania") WHERE (("fecha_baja" IS NULL) AND ("capitania" IS NOT NULL));



CREATE UNIQUE INDEX "familia_tutores_un_contacto_principal" ON "public"."familia_tutores" USING "btree" ("familia_id") WHERE "es_contacto_principal";



CREATE UNIQUE INDEX "familiares_deportista_una_vez" ON "public"."familiares_deportista" USING "btree" ("familia_id", "persona_deportista_id");



CREATE INDEX "historial_cierres_automaticos_sesion_id_idx" ON "public"."historial_cierres_automaticos" USING "btree" ("sesion_id");



CREATE INDEX "idx_aceptaciones_textos_legales_en_nombre_de_persona_id" ON "public"."aceptaciones_textos_legales" USING "btree" ("en_nombre_de_persona_id");



CREATE INDEX "idx_asistencias_evento_deportista_id" ON "public"."asistencias_evento" USING "btree" ("deportista_id");



CREATE INDEX "idx_asistencias_evento_evento_id" ON "public"."asistencias_evento" USING "btree" ("evento_id");



CREATE INDEX "idx_asistencias_evento_respondido_por" ON "public"."asistencias_evento" USING "btree" ("respondido_por");



CREATE INDEX "idx_catalogo_competiciones_proveedor_proveedor_id" ON "public"."catalogo_competiciones_proveedor" USING "btree" ("proveedor_id");



CREATE INDEX "idx_cierres_pabellon_asignado_a" ON "public"."cierres_pabellon" USING "btree" ("asignado_a");



CREATE INDEX "idx_cierres_pabellon_completado_por" ON "public"."cierres_pabellon" USING "btree" ("completado_por");



CREATE INDEX "idx_cierres_pabellon_items_item_id" ON "public"."cierres_pabellon_items" USING "btree" ("item_id");



CREATE INDEX "idx_clasificaciones_competicion_id" ON "public"."clasificaciones" USING "btree" ("competicion_id");



CREATE INDEX "idx_clasificaciones_equipo_id" ON "public"."clasificaciones" USING "btree" ("equipo_id");



CREATE INDEX "idx_competiciones_equipo_id" ON "public"."competiciones" USING "btree" ("equipo_id");



CREATE INDEX "idx_competiciones_proveedor_id" ON "public"."competiciones" USING "btree" ("proveedor_id");



CREATE INDEX "idx_convocatorias_partido_deportista_id" ON "public"."convocatorias_partido" USING "btree" ("deportista_id");



CREATE INDEX "idx_equipo_deportista_posiciones_equipo_deportista_id" ON "public"."equipo_deportista_posiciones" USING "btree" ("equipo_deportista_id");



CREATE INDEX "idx_equipo_deportistas_equipo_id" ON "public"."equipo_deportistas" USING "btree" ("equipo_id");



CREATE INDEX "idx_equipo_deportistas_persona_id" ON "public"."equipo_deportistas" USING "btree" ("persona_id");



CREATE INDEX "idx_equipos_club_id" ON "public"."equipos" USING "btree" ("club_id");



CREATE INDEX "idx_equipos_entrenador_principal_id" ON "public"."equipos" USING "btree" ("entrenador_principal_id");



CREATE INDEX "idx_equipos_entrenador_secundario_id" ON "public"."equipos" USING "btree" ("entrenador_secundario_id");



CREATE INDEX "idx_equipos_temporada_id" ON "public"."equipos" USING "btree" ("temporada_id");



CREATE INDEX "idx_evento_canchas_cancha_id" ON "public"."evento_canchas" USING "btree" ("cancha_id");



CREATE INDEX "idx_eventos_cancha_id_fecha_hora" ON "public"."eventos" USING "btree" ("cancha_id", "fecha_hora");



CREATE INDEX "idx_eventos_equipo_id_fecha_hora" ON "public"."eventos" USING "btree" ("equipo_id", "fecha_hora");



CREATE INDEX "idx_eventos_fecha_hora" ON "public"."eventos" USING "btree" ("fecha_hora");



CREATE INDEX "idx_eventos_pabellon_id" ON "public"."eventos" USING "btree" ("pabellon_id");



CREATE INDEX "idx_familia_tutores_persona_id" ON "public"."familia_tutores" USING "btree" ("persona_id");



CREATE INDEX "idx_familiares_deportista_familia_id" ON "public"."familiares_deportista" USING "btree" ("familia_id");



CREATE INDEX "idx_familiares_deportista_persona_deportista_id" ON "public"."familiares_deportista" USING "btree" ("persona_deportista_id");



CREATE INDEX "idx_historial_balones_cambiado_por" ON "public"."historial_balones" USING "btree" ("cambiado_por");



CREATE INDEX "idx_historial_balones_sesion_id" ON "public"."historial_balones" USING "btree" ("sesion_id");



CREATE INDEX "idx_historial_cancelaciones_actor_id" ON "public"."historial_cancelaciones" USING "btree" ("actor_id");



CREATE INDEX "idx_historial_cancelaciones_cancha_id" ON "public"."historial_cancelaciones" USING "btree" ("cancha_id");



CREATE INDEX "idx_historial_cancelaciones_equipo_id" ON "public"."historial_cancelaciones" USING "btree" ("equipo_id");



CREATE INDEX "idx_historial_cancelaciones_horario_planificado_id" ON "public"."historial_cancelaciones" USING "btree" ("horario_planificado_id");



CREATE INDEX "idx_historial_cancelaciones_sesion_id" ON "public"."historial_cancelaciones" USING "btree" ("sesion_id");



CREATE INDEX "idx_historial_intentos_acceso_bloqueado_usuario_id" ON "public"."historial_intentos_acceso_bloqueado" USING "btree" ("usuario_id");



CREATE INDEX "idx_historial_operaciones_responsable_cambiado_por" ON "public"."historial_operaciones_responsable" USING "btree" ("cambiado_por");



CREATE INDEX "idx_historial_operaciones_responsable_operacion_id" ON "public"."historial_operaciones_responsable" USING "btree" ("operacion_id");



CREATE INDEX "idx_historial_operaciones_responsable_responsable_anterior_id" ON "public"."historial_operaciones_responsable" USING "btree" ("responsable_anterior_id");



CREATE INDEX "idx_historial_operaciones_responsable_responsable_nuevo_id" ON "public"."historial_operaciones_responsable" USING "btree" ("responsable_nuevo_id");



CREATE INDEX "idx_historial_reasignaciones_entrenador_anterior_id" ON "public"."historial_reasignaciones" USING "btree" ("entrenador_anterior_id");



CREATE INDEX "idx_historial_reasignaciones_entrenador_nuevo_id" ON "public"."historial_reasignaciones" USING "btree" ("entrenador_nuevo_id");



CREATE INDEX "idx_historial_reasignaciones_equipo_id" ON "public"."historial_reasignaciones" USING "btree" ("equipo_id");



CREATE INDEX "idx_historial_reasignaciones_partido_id" ON "public"."historial_reasignaciones" USING "btree" ("partido_id");



CREATE INDEX "idx_historial_reasignaciones_reasignado_por" ON "public"."historial_reasignaciones" USING "btree" ("reasignado_por");



CREATE INDEX "idx_historial_reasignaciones_sesion_id" ON "public"."historial_reasignaciones" USING "btree" ("sesion_id");



CREATE INDEX "idx_historial_sincronizaciones_competicion_competicion_id" ON "public"."historial_sincronizaciones_competicion" USING "btree" ("competicion_id");



CREATE INDEX "idx_historial_sincronizaciones_competicion_proveedor_id" ON "public"."historial_sincronizaciones_competicion" USING "btree" ("proveedor_id");



CREATE INDEX "idx_liga_arbitros_asignaciones_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("edicion_id");



CREATE INDEX "idx_liga_arbitros_asignaciones_jornada_id_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("jornada_id", "edicion_id");



CREATE INDEX "idx_liga_arbitros_asignaciones_partido_id_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("partido_id", "edicion_id");



CREATE INDEX "idx_liga_arbitros_asignaciones_persona_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id");



CREATE INDEX "idx_liga_ediciones_club_id" ON "public"."liga_ediciones" USING "btree" ("club_id");



CREATE INDEX "idx_liga_ediciones_temporada_id" ON "public"."liga_ediciones" USING "btree" ("temporada_id");



CREATE INDEX "idx_liga_jornada_equipos_participante_id" ON "public"."liga_jornada_equipos" USING "btree" ("participante_id");



CREATE INDEX "idx_liga_jornadas_edicion_id" ON "public"."liga_jornadas" USING "btree" ("edicion_id");



CREATE INDEX "idx_liga_jornadas_liga_pabellon_id" ON "public"."liga_jornadas" USING "btree" ("liga_pabellon_id");



CREATE INDEX "idx_liga_pabellones_edicion_id" ON "public"."liga_pabellones" USING "btree" ("edicion_id");



CREATE INDEX "idx_liga_pabellones_pabellon_id" ON "public"."liga_pabellones" USING "btree" ("pabellon_id") WHERE ("pabellon_id" IS NOT NULL);



CREATE INDEX "idx_liga_participantes_edicion_id" ON "public"."liga_participantes" USING "btree" ("edicion_id");



CREATE INDEX "idx_liga_participantes_equipo_id" ON "public"."liga_participantes" USING "btree" ("equipo_id") WHERE ("equipo_id" IS NOT NULL);



CREATE INDEX "idx_liga_participantes_liga_club_id" ON "public"."liga_participantes" USING "btree" ("liga_club_id");



CREATE INDEX "idx_liga_partidos_arbitro_finaliza_id" ON "public"."liga_partidos" USING "btree" ("arbitro_finaliza_id") WHERE ("arbitro_finaliza_id" IS NOT NULL);



CREATE INDEX "idx_liga_partidos_arbitro_inicia_id" ON "public"."liga_partidos" USING "btree" ("arbitro_inicia_id") WHERE ("arbitro_inicia_id" IS NOT NULL);



CREATE INDEX "idx_liga_partidos_ausente_id" ON "public"."liga_partidos" USING "btree" ("ausente_id");



CREATE INDEX "idx_liga_partidos_correcciones_partido_id" ON "public"."liga_partidos_correcciones" USING "btree" ("partido_id");



CREATE INDEX "idx_liga_partidos_correcciones_persona_id" ON "public"."liga_partidos_correcciones" USING "btree" ("persona_id") WHERE ("persona_id" IS NOT NULL);



CREATE INDEX "idx_liga_partidos_edicion_id" ON "public"."liga_partidos" USING "btree" ("edicion_id");



CREATE INDEX "idx_liga_partidos_jornada_id" ON "public"."liga_partidos" USING "btree" ("jornada_id");



CREATE INDEX "idx_liga_partidos_jornada_id_edicion_id" ON "public"."liga_partidos" USING "btree" ("jornada_id", "edicion_id");



CREATE INDEX "idx_liga_partidos_local_id" ON "public"."liga_partidos" USING "btree" ("local_id");



CREATE INDEX "idx_liga_partidos_puntos_partido_set" ON "public"."liga_partidos_puntos" USING "btree" ("partido_id", "set_numero", "id");



CREATE INDEX "idx_liga_partidos_tiempos_muertos_partido_set" ON "public"."liga_partidos_tiempos_muertos" USING "btree" ("partido_id", "set_numero", "id");



CREATE INDEX "idx_liga_partidos_visitante_id" ON "public"."liga_partidos" USING "btree" ("visitante_id");



CREATE INDEX "idx_liga_sorteos_edicion_id" ON "public"."liga_sorteos" USING "btree" ("edicion_id");



CREATE INDEX "idx_marcadores_partido_partido_derbi_id" ON "public"."marcadores_partido" USING "btree" ("partido_derbi_id") WHERE ("partido_derbi_id" IS NOT NULL);



CREATE INDEX "idx_mensajes_equipo_destinatarios_mensaje_id" ON "public"."mensajes_equipo_destinatarios" USING "btree" ("mensaje_id");



CREATE INDEX "idx_mensajes_equipo_entrenador_id_publicado_en" ON "public"."mensajes_equipo" USING "btree" ("entrenador_id", "publicado_en" DESC);



CREATE INDEX "idx_mensajes_equipo_lecturas_usuario_id" ON "public"."mensajes_equipo_lecturas" USING "btree" ("usuario_id");



CREATE INDEX "idx_operaciones_cancha_id" ON "public"."operaciones" USING "btree" ("cancha_id");



CREATE INDEX "idx_operaciones_creador_id" ON "public"."operaciones" USING "btree" ("creador_id");



CREATE INDEX "idx_operaciones_equipo_id" ON "public"."operaciones" USING "btree" ("equipo_id");



CREATE INDEX "idx_operaciones_pabellon_id" ON "public"."operaciones" USING "btree" ("pabellon_id");



CREATE INDEX "idx_operaciones_partido_id" ON "public"."operaciones" USING "btree" ("partido_id");



CREATE INDEX "idx_operaciones_persona_id" ON "public"."operaciones" USING "btree" ("persona_id");



CREATE INDEX "idx_operaciones_responsable_id" ON "public"."operaciones" USING "btree" ("responsable_id");



CREATE INDEX "idx_operaciones_resuelta_por" ON "public"."operaciones" USING "btree" ("resuelta_por");



CREATE INDEX "idx_operaciones_resumen_temporada_cancha_id" ON "public"."operaciones_resumen_temporada" USING "btree" ("cancha_id") WHERE ("cancha_id" IS NOT NULL);



CREATE INDEX "idx_operaciones_resumen_temporada_pabellon_id" ON "public"."operaciones_resumen_temporada" USING "btree" ("pabellon_id") WHERE ("pabellon_id" IS NOT NULL);



CREATE INDEX "idx_operaciones_sesion_id" ON "public"."operaciones" USING "btree" ("sesion_id");



CREATE INDEX "idx_pabellones_club_id" ON "public"."pabellones" USING "btree" ("club_id");



CREATE INDEX "idx_partidos_competicion_id" ON "public"."partidos" USING "btree" ("competicion_id");



CREATE INDEX "idx_partidos_convocatoria_generada_por" ON "public"."partidos" USING "btree" ("convocatoria_generada_por");



CREATE INDEX "idx_partidos_entrenador_id" ON "public"."partidos" USING "btree" ("entrenador_id");



CREATE INDEX "idx_partidos_entrenador_real_id" ON "public"."partidos" USING "btree" ("entrenador_real_id");



CREATE INDEX "idx_persona_roles_persona_id" ON "public"."persona_roles" USING "btree" ("persona_id");



CREATE INDEX "idx_personas_club_id" ON "public"."personas" USING "btree" ("club_id");



CREATE INDEX "idx_proveedores_competicion_club_id" ON "public"."proveedores_competicion" USING "btree" ("club_id");



CREATE INDEX "idx_sesiones_autenticacion_usuario_id" ON "public"."sesiones_autenticacion" USING "btree" ("usuario_id");



CREATE INDEX "idx_sesiones_entrenador_asignado_id" ON "public"."sesiones" USING "btree" ("entrenador_asignado_id");



CREATE INDEX "idx_sesiones_entrenador_real_id" ON "public"."sesiones" USING "btree" ("entrenador_real_id");



CREATE INDEX "idx_temporada_organizadores_club_id" ON "public"."temporada_organizadores" USING "btree" ("club_id");



CREATE INDEX "idx_temporada_organizadores_proveedor_id" ON "public"."temporada_organizadores" USING "btree" ("proveedor_id");



CREATE INDEX "idx_temporadas_club_id" ON "public"."temporadas" USING "btree" ("club_id");



CREATE INDEX "idx_tokens_credencial_usuario_id_tipo" ON "public"."tokens_credencial" USING "btree" ("usuario_id", "tipo");



CREATE INDEX "idx_usuarios_persona_id" ON "public"."usuarios" USING "btree" ("persona_id");



CREATE INDEX "intentos_acceso_creado_en_idx" ON "public"."intentos_acceso" USING "btree" ("creado_en");



CREATE INDEX "intentos_acceso_identificador_idx" ON "public"."intentos_acceso" USING "btree" ("tipo", "identificador_hash", "creado_en");



CREATE INDEX "intentos_acceso_ip_idx" ON "public"."intentos_acceso" USING "btree" ("tipo", "ip_hash", "creado_en") WHERE ("ip_hash" IS NOT NULL);



CREATE UNIQUE INDEX "liga_arbitros_asignaciones_edicion_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "edicion_id") WHERE (("jornada_id" IS NULL) AND ("partido_id" IS NULL));



CREATE UNIQUE INDEX "liga_arbitros_asignaciones_jornada_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "jornada_id") WHERE ("jornada_id" IS NOT NULL);



CREATE UNIQUE INDEX "liga_arbitros_asignaciones_partido_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "partido_id") WHERE ("partido_id" IS NOT NULL);



CREATE UNIQUE INDEX "liga_clubes_proveedor_nombre_unico" ON "public"."liga_clubes" USING "btree" ("proveedor_id", "lower"("btrim"("nombre")));



CREATE UNIQUE INDEX "liga_pabellones_edicion_nombre_key" ON "public"."liga_pabellones" USING "btree" ("edicion_id", "lower"("nombre")) WHERE ("pabellon_id" IS NULL);



CREATE UNIQUE INDEX "liga_pabellones_edicion_pabellon_key" ON "public"."liga_pabellones" USING "btree" ("edicion_id", "pabellon_id") WHERE ("pabellon_id" IS NOT NULL);



CREATE UNIQUE INDEX "liga_participantes_edicion_equipo_key" ON "public"."liga_participantes" USING "btree" ("edicion_id", "equipo_id") WHERE ("equipo_id" IS NOT NULL);



CREATE UNIQUE INDEX "liga_participantes_edicion_nombre_key" ON "public"."liga_participantes" USING "btree" ("edicion_id", "lower"("nombre")) WHERE ("equipo_id" IS NULL);



CREATE UNIQUE INDEX "liga_partidos_edicion_cruce_key" ON "public"."liga_partidos" USING "btree" ("edicion_id", LEAST(("local_id")::"text", ("visitante_id")::"text"), GREATEST(("local_id")::"text", ("visitante_id")::"text")) WHERE ("estado" <> 'no_jugado'::"text");



CREATE UNIQUE INDEX "liga_partidos_jornada_franja_cancha_key" ON "public"."liga_partidos" USING "btree" ("jornada_id", "franja", "cancha") WHERE ("estado" <> 'no_jugado'::"text");



CREATE INDEX "pabellon_checklist_items_pabellon_id_idx" ON "public"."pabellon_checklist_items" USING "btree" ("pabellon_id", "orden");



CREATE INDEX "partidos_competicion_competicion_jornada_idx" ON "public"."partidos_competicion" USING "btree" ("competicion_id", "jornada");



CREATE UNIQUE INDEX "partidos_competicion_external_id_unico" ON "public"."partidos" USING "btree" ("competicion_id", "external_id") WHERE ("external_id" IS NOT NULL);



CREATE UNIQUE INDEX "temporadas_una_activa_por_club" ON "public"."temporadas" USING "btree" ("club_id") WHERE ("activa" = true);



CREATE UNIQUE INDEX "usuarios_email_unico" ON "public"."usuarios" USING "btree" ("lower"("email"));



CREATE UNIQUE INDEX "usuarios_username_unico" ON "public"."usuarios" USING "btree" ("lower"("username")) WHERE ("username" IS NOT NULL);



CREATE INDEX "visitas_web_publica_dia_idx" ON "public"."visitas_web_publica" USING "btree" ("dia");



CREATE OR REPLACE TRIGGER "aceptaciones_textos_legales_inmutable" BEFORE UPDATE ON "public"."aceptaciones_textos_legales" FOR EACH ROW EXECUTE FUNCTION "public"."aceptaciones_textos_legales_inmutable"();



CREATE OR REPLACE TRIGGER "al_cambiar_balones" AFTER UPDATE ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."registrar_cambio_balones"();



CREATE OR REPLACE TRIGGER "al_cambiar_estado_incidencia" BEFORE UPDATE ON "public"."operaciones" FOR EACH ROW WHEN ((("new"."tipo" = 'incidencia'::"text") AND ("new"."estado" IS DISTINCT FROM "old"."estado"))) EXECUTE FUNCTION "public"."registrar_resolucion_incidencia"();



CREATE OR REPLACE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado", "fecha_por_confirmar", "lugar" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();



CREATE OR REPLACE TRIGGER "al_cambiar_principal_equipo_actualizar_partidos" AFTER UPDATE OF "entrenador_principal_id" ON "public"."equipos" FOR EACH ROW WHEN (("new"."entrenador_principal_id" IS DISTINCT FROM "old"."entrenador_principal_id")) EXECUTE FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"();



CREATE OR REPLACE TRIGGER "al_crear_partido_asignar_principal" BEFORE INSERT ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."asignar_entrenador_principal_partido"();



CREATE OR REPLACE TRIGGER "al_generar_sesion_planificada_comprobar_conflicto" AFTER INSERT ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"();



CREATE OR REPLACE TRIGGER "al_mover_evento_partido_recalcular_conflictos" AFTER UPDATE OF "fecha_hora", "cancha_id", "pabellon_id" ON "public"."eventos" FOR EACH ROW WHEN ((("new"."tipo" = 'partido'::"text") AND (("new"."fecha_hora" IS DISTINCT FROM "old"."fecha_hora") OR ("new"."cancha_id" IS DISTINCT FROM "old"."cancha_id") OR ("new"."pabellon_id" IS DISTINCT FROM "old"."pabellon_id")))) EXECUTE FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"();



CREATE OR REPLACE TRIGGER "asignar_username_nominal" BEFORE INSERT ON "public"."usuarios" FOR EACH ROW EXECUTE FUNCTION "public"."asignar_username_nominal"();



CREATE OR REPLACE TRIGGER "auditar_datos_federativos_persona" AFTER INSERT OR DELETE OR UPDATE ON "public"."datos_federativos_persona" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_familia_tutores" AFTER INSERT OR DELETE OR UPDATE ON "public"."familia_tutores" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_familiares_deportista" AFTER INSERT OR DELETE OR UPDATE ON "public"."familiares_deportista" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_familias" AFTER INSERT OR DELETE OR UPDATE ON "public"."familias" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_persona_roles" AFTER INSERT OR DELETE OR UPDATE ON "public"."persona_roles" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_personas" AFTER INSERT OR DELETE OR UPDATE ON "public"."personas" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "auditar_usuarios" AFTER INSERT OR DELETE OR UPDATE ON "public"."usuarios" FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();



CREATE OR REPLACE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."catalogo_competiciones_proveedor" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');



CREATE OR REPLACE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."clasificaciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');



CREATE OR REPLACE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."configuracion_alertas" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');



CREATE OR REPLACE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."partidos_competicion" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."competiciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."eventos" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."liga_ediciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."marcadores_partido" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."operaciones_resumen_temporada" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."patrocinadores" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."temporada_organizadores" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');



CREATE OR REPLACE TRIGGER "recalcular_username_nominal" AFTER UPDATE OF "nombre_pila", "primer_apellido", "segundo_apellido" ON "public"."personas" FOR EACH ROW WHEN (((("old"."nombre_pila" IS DISTINCT FROM "new"."nombre_pila") OR ("old"."primer_apellido" IS DISTINCT FROM "new"."primer_apellido")) OR ("old"."segundo_apellido" IS DISTINCT FROM "new"."segundo_apellido"))) EXECUTE FUNCTION "public"."recalcular_username_nominal"();



CREATE OR REPLACE TRIGGER "textos_legales_fijar_hash" BEFORE INSERT ON "public"."textos_legales" FOR EACH ROW EXECUTE FUNCTION "public"."textos_legales_fijar_hash"();



CREATE OR REPLACE TRIGGER "textos_legales_inmutable" BEFORE DELETE OR UPDATE ON "public"."textos_legales" FOR EACH ROW EXECUTE FUNCTION "public"."textos_legales_inmutable"();



CREATE OR REPLACE TRIGGER "validar_entrenador_horario" BEFORE INSERT OR UPDATE OF "entrenador_habitual_id" ON "public"."horarios_planificados" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenador_horario"();



CREATE OR REPLACE TRIGGER "validar_entrenadores_equipo" BEFORE INSERT OR UPDATE OF "entrenador_principal_id", "entrenador_secundario_id" ON "public"."equipos" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_equipo"();



CREATE OR REPLACE TRIGGER "validar_entrenadores_partido" BEFORE INSERT OR UPDATE OF "entrenador_id", "entrenador_real_id" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_partido"();



CREATE OR REPLACE TRIGGER "validar_entrenadores_sesion" BEFORE UPDATE OF "entrenador_asignado_id", "entrenador_real_id" ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_sesion"();



CREATE OR REPLACE TRIGGER "validar_responsable_operacion" BEFORE INSERT OR UPDATE OF "responsable_id" ON "public"."operaciones" FOR EACH ROW EXECUTE FUNCTION "public"."validar_responsable_operacion"();



ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_en_nombre_de_persona_id_fkey" FOREIGN KEY ("en_nombre_de_persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_texto_legal_id_fkey" FOREIGN KEY ("texto_legal_id") REFERENCES "public"."textos_legales"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_deportista_id_fkey" FOREIGN KEY ("deportista_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_respondido_por_fkey" FOREIGN KEY ("respondido_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."canchas_balones"
    ADD CONSTRAINT "canchas_balones_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."canchas"
    ADD CONSTRAINT "canchas_cerrado_por_fkey" FOREIGN KEY ("cerrado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."canchas"
    ADD CONSTRAINT "canchas_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."catalogo_competiciones_proveedor"
    ADD CONSTRAINT "catalogo_competiciones_proveedor_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_asignado_a_fkey" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_completado_por_fkey" FOREIGN KEY ("completado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."cierres_pabellon_items"
    ADD CONSTRAINT "cierres_pabellon_items_cierre_id_fkey" FOREIGN KEY ("cierre_id") REFERENCES "public"."cierres_pabellon"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cierres_pabellon_items"
    ADD CONSTRAINT "cierres_pabellon_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."pabellon_checklist_items"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."clasificaciones"
    ADD CONSTRAINT "clasificaciones_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."clasificaciones"
    ADD CONSTRAINT "clasificaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_deportista_id_fkey" FOREIGN KEY ("deportista_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."credenciales_usuario"
    ADD CONSTRAINT "credenciales_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."datos_bloqueados_persona"
    ADD CONSTRAINT "datos_bloqueados_persona_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."datos_federativos_persona"
    ADD CONSTRAINT "datos_federativos_persona_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipo_deportista_posiciones"
    ADD CONSTRAINT "equipo_deportista_posiciones_equipo_deportista_id_fkey" FOREIGN KEY ("equipo_deportista_id") REFERENCES "public"."equipo_deportistas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipo_deportistas"
    ADD CONSTRAINT "equipo_deportistas_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."equipo_deportistas"
    ADD CONSTRAINT "equipo_deportistas_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_entrenador_principal_id_fkey" FOREIGN KEY ("entrenador_principal_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_entrenador_secundario_id_fkey" FOREIGN KEY ("entrenador_secundario_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."equipos"
    ADD CONSTRAINT "equipos_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."evento_canchas"
    ADD CONSTRAINT "evento_canchas_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."evento_canchas"
    ADD CONSTRAINT "evento_canchas_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_horario_planificado_id_fkey" FOREIGN KEY ("horario_planificado_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."eventos"
    ADD CONSTRAINT "eventos_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."familia_tutores"
    ADD CONSTRAINT "familia_tutores_familia_id_fkey" FOREIGN KEY ("familia_id") REFERENCES "public"."familias"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."familia_tutores"
    ADD CONSTRAINT "familia_tutores_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."familiares_deportista"
    ADD CONSTRAINT "familiares_deportista_familia_id_fkey" FOREIGN KEY ("familia_id") REFERENCES "public"."familias"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."familiares_deportista"
    ADD CONSTRAINT "familiares_deportista_persona_deportista_id_fkey" FOREIGN KEY ("persona_deportista_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."familias"
    ADD CONSTRAINT "familias_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."historial_balones"
    ADD CONSTRAINT "historial_balones_cambiado_por_fkey" FOREIGN KEY ("cambiado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_balones"
    ADD CONSTRAINT "historial_balones_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_horario_planificado_id_fkey" FOREIGN KEY ("horario_planificado_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_cancelaciones"
    ADD CONSTRAINT "historial_cancelaciones_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_cierres_automaticos"
    ADD CONSTRAINT "historial_cierres_automaticos_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_intentos_acceso_bloqueado"
    ADD CONSTRAINT "historial_intentos_acceso_bloqueado_perfil_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_operaciones_responsable"
    ADD CONSTRAINT "historial_operaciones_responsable_cambiado_por_fkey" FOREIGN KEY ("cambiado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_operaciones_responsable"
    ADD CONSTRAINT "historial_operaciones_responsable_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_operaciones_responsable"
    ADD CONSTRAINT "historial_operaciones_responsable_responsable_anterior_id_fkey" FOREIGN KEY ("responsable_anterior_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_operaciones_responsable"
    ADD CONSTRAINT "historial_operaciones_responsable_responsable_nuevo_id_fkey" FOREIGN KEY ("responsable_nuevo_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_entrenador_anterior_id_fkey" FOREIGN KEY ("entrenador_anterior_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_entrenador_nuevo_id_fkey" FOREIGN KEY ("entrenador_nuevo_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_reasignado_por_fkey" FOREIGN KEY ("reasignado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_sincronizaciones_competicion"
    ADD CONSTRAINT "historial_sincronizaciones_competicion_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."historial_sincronizaciones_competicion"
    ADD CONSTRAINT "historial_sincronizaciones_competicion_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."horarios_ocurrencias_canceladas"
    ADD CONSTRAINT "horarios_ocurrencias_canceladas_cancelado_por_fkey" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."horarios_ocurrencias_canceladas"
    ADD CONSTRAINT "horarios_ocurrencias_canceladas_horario_planificado_id_fkey" FOREIGN KEY ("horario_planificado_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_compartido_con_id_fkey" FOREIGN KEY ("compartido_con_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_entrenador_habitual_id_fkey" FOREIGN KEY ("entrenador_habitual_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_fusionado_con_id_fkey" FOREIGN KEY ("fusionado_con_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_jornada_edicion_fkey" FOREIGN KEY ("jornada_id", "edicion_id") REFERENCES "public"."liga_jornadas"("id", "edicion_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_partido_edicion_fkey" FOREIGN KEY ("partido_id", "edicion_id") REFERENCES "public"."liga_partidos"("id", "edicion_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_arbitros_asignaciones"
    ADD CONSTRAINT "liga_arbitros_asignaciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_clubes"
    ADD CONSTRAINT "liga_clubes_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_clubes"
    ADD CONSTRAINT "liga_clubes_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_ediciones"
    ADD CONSTRAINT "liga_ediciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_ediciones"
    ADD CONSTRAINT "liga_ediciones_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_ediciones"
    ADD CONSTRAINT "liga_ediciones_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_jornada_equipos"
    ADD CONSTRAINT "liga_jornada_equipos_jornada_id_fkey" FOREIGN KEY ("jornada_id") REFERENCES "public"."liga_jornadas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_jornada_equipos"
    ADD CONSTRAINT "liga_jornada_equipos_participante_id_fkey" FOREIGN KEY ("participante_id") REFERENCES "public"."liga_participantes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_jornadas"
    ADD CONSTRAINT "liga_jornadas_liga_pabellon_id_fkey" FOREIGN KEY ("liga_pabellon_id") REFERENCES "public"."liga_pabellones"("id");



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_cancha_1_id_fkey" FOREIGN KEY ("cancha_1_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_cancha_2_id_fkey" FOREIGN KEY ("cancha_2_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_pabellones"
    ADD CONSTRAINT "liga_pabellones_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_liga_club_id_fkey" FOREIGN KEY ("liga_club_id") REFERENCES "public"."liga_clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_arbitro_finaliza_id_fkey" FOREIGN KEY ("arbitro_finaliza_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_arbitro_inicia_id_fkey" FOREIGN KEY ("arbitro_inicia_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_ausente_id_fkey" FOREIGN KEY ("ausente_id") REFERENCES "public"."liga_participantes"("id");



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_partidos_correcciones"
    ADD CONSTRAINT "liga_partidos_correcciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_partidos_correcciones"
    ADD CONSTRAINT "liga_partidos_correcciones_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_partidos_correcciones"
    ADD CONSTRAINT "liga_partidos_correcciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_jornada_edicion_fkey" FOREIGN KEY ("jornada_id", "edicion_id") REFERENCES "public"."liga_jornadas"("id", "edicion_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_local_id_fkey" FOREIGN KEY ("local_id") REFERENCES "public"."liga_participantes"("id");



ALTER TABLE ONLY "public"."liga_partidos_puntos"
    ADD CONSTRAINT "liga_partidos_puntos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_partidos_puntos"
    ADD CONSTRAINT "liga_partidos_puntos_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_partidos_tiempos_muertos"
    ADD CONSTRAINT "liga_partidos_tiempos_muertos_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_visitante_id_fkey" FOREIGN KEY ("visitante_id") REFERENCES "public"."liga_participantes"("id");



ALTER TABLE ONLY "public"."liga_sorteos"
    ADD CONSTRAINT "liga_sorteos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."liga_sorteos"
    ADD CONSTRAINT "liga_sorteos_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."marcadores_partido"
    ADD CONSTRAINT "marcadores_partido_partido_derbi_id_fkey" FOREIGN KEY ("partido_derbi_id") REFERENCES "public"."partidos"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."marcadores_partido"
    ADD CONSTRAINT "marcadores_partido_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mensajes_equipo_destinatarios"
    ADD CONSTRAINT "mensajes_equipo_destinatarios_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mensajes_equipo_destinatarios"
    ADD CONSTRAINT "mensajes_equipo_destinatarios_mensaje_id_fkey" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes_equipo"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mensajes_equipo"
    ADD CONSTRAINT "mensajes_equipo_entrenador_id_fkey" FOREIGN KEY ("entrenador_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_mensaje_id_fkey" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes_equipo"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_creador_id_fkey" FOREIGN KEY ("creador_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_resuelta_por_fkey" FOREIGN KEY ("resuelta_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operaciones"
    ADD CONSTRAINT "operaciones_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pabellon_checklist_items"
    ADD CONSTRAINT "pabellon_checklist_items_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pabellones"
    ADD CONSTRAINT "pabellones_cerrado_por_fkey" FOREIGN KEY ("cerrado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."pabellones"
    ADD CONSTRAINT "pabellones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."pabellones"
    ADD CONSTRAINT "pabellones_proveedor_direccion_id_fkey" FOREIGN KEY ("proveedor_direccion_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."partidos_competicion"
    ADD CONSTRAINT "partidos_competicion_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_convocatoria_generada_por_fkey" FOREIGN KEY ("convocatoria_generada_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_entrenador_id_fkey" FOREIGN KEY ("entrenador_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_entrenador_real_id_fkey" FOREIGN KEY ("entrenador_real_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."patrocinadores"
    ADD CONSTRAINT "patrocinadores_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."personas"
    ADD CONSTRAINT "personas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sesiones_autenticacion"
    ADD CONSTRAINT "sesiones_autenticacion_perfil_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sesiones"
    ADD CONSTRAINT "sesiones_entrenador_asignado_id_fkey" FOREIGN KEY ("entrenador_asignado_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sesiones"
    ADD CONSTRAINT "sesiones_entrenador_real_id_fkey" FOREIGN KEY ("entrenador_real_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sesiones"
    ADD CONSTRAINT "sesiones_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."temporada_organizadores"
    ADD CONSTRAINT "temporada_organizadores_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."temporada_organizadores"
    ADD CONSTRAINT "temporada_organizadores_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."temporada_organizadores"
    ADD CONSTRAINT "temporada_organizadores_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."temporadas"
    ADD CONSTRAINT "temporadas_cerrada_por_fkey" FOREIGN KEY ("cerrada_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."temporadas"
    ADD CONSTRAINT "temporadas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."textos_legales"
    ADD CONSTRAINT "textos_legales_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."tokens_credencial"
    ADD CONSTRAINT "tokens_credencial_perfil_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."usuarios"
    ADD CONSTRAINT "usuarios_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;



CREATE POLICY "Admin o material gestiona los balones" ON "public"."canchas_balones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['admin'::"text", 'responsable_material'::"text"]) AS "usuario_activo_con_rol"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['admin'::"text", 'responsable_material'::"text"]) AS "usuario_activo_con_rol")));



CREATE POLICY "Admin o secretaria gestiona las familias de su club" ON "public"."familias" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin o secretaria gestiona las personas de su club" ON "public"."personas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin o secretaria gestiona los datos federativos de su club" ON "public"."datos_federativos_persona" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."persona_es_de_mi_club"("datos_federativos_persona"."persona_id") AS "persona_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."persona_es_de_mi_club"("datos_federativos_persona"."persona_id") AS "persona_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON "public"."familiares_deportista" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familiares_deportista"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familiares_deportista"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON "public"."persona_roles" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND (( SELECT "public"."es_admin"() AS "es_admin") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'responsable_material'::"text"]))))))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND (( SELECT "public"."es_admin"() AS "es_admin") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'responsable_material'::"text"])))))));



CREATE POLICY "Admin o secretaria gestiona los tutores de su club" ON "public"."familia_tutores" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familia_tutores"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familia_tutores"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin o secretaria gestiona los usuarios de su club" ON "public"."usuarios" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."persona_es_de_mi_club"("usuarios"."persona_id") AS "persona_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."persona_es_de_mi_club"("usuarios"."persona_id") AS "persona_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales" FOR SELECT TO "app_voleibol" USING ((("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "Cada usuario marca sus lecturas" ON "public"."mensajes_equipo_lecturas" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("usuario_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id"))));



CREATE POLICY "Cada usuario registra sus propios acuses" ON "public"."aceptaciones_textos_legales" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("usuario_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")))));



CREATE POLICY "Cada usuario ve sus lecturas" ON "public"."mensajes_equipo_lecturas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("usuario_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id"))));



CREATE POLICY "Cambiar la respuesta propia o de un hijo" ON "public"."asistencias_evento" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."persona_propia_o_a_cargo"("asistencias_evento"."deportista_id") AS "persona_propia_o_a_cargo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."persona_propia_o_a_cargo"("asistencias_evento"."deportista_id") AS "persona_propia_o_a_cargo")));



CREATE POLICY "Deportivo o personas ve el historial de reasignaciones" ON "public"."historial_reasignaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas")));



CREATE POLICY "Deportivo registra las sincronizaciones" ON "public"."historial_sincronizaciones_competicion" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "Deportivo ve las sincronizaciones" ON "public"."historial_sincronizaciones_competicion" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El admin configura las alertas" ON "public"."configuracion_alertas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona el club" ON "public"."clubes" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona la checklist" ON "public"."pabellon_checklist_items" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona las canchas" ON "public"."canchas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona los pabellones" ON "public"."pabellones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona los patrocinadores" ON "public"."patrocinadores" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El admin gestiona los textos legales" ON "public"."textos_legales" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "El entrenador del equipo convoca" ON "public"."convocatorias_partido" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."entrena_partido"("convocatorias_partido"."partido_id") AS "entrena_partido")));



CREATE POLICY "El entrenador del equipo desconvoca" ON "public"."convocatorias_partido" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."entrena_partido"("convocatorias_partido"."partido_id") AS "entrena_partido")));



CREATE POLICY "El entrenador del equipo publica" ON "public"."mensajes_equipo_destinatarios" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."entrena_equipo"("mensajes_equipo_destinatarios"."equipo_id") AS "entrena_equipo")));



CREATE POLICY "El entrenador del equipo retira" ON "public"."mensajes_equipo_destinatarios" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."entrena_equipo"("mensajes_equipo_destinatarios"."equipo_id") AS "entrena_equipo")));



CREATE POLICY "El entrenador del equipo retira asistencias" ON "public"."asistencias_evento" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."entrena_evento"("asistencias_evento"."evento_id") AS "entrena_evento")));



CREATE POLICY "El organizador borra partidos de liga" ON "public"."liga_partidos" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador crea partidos de liga" ON "public"."liga_partidos" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_arbitros_asignaciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_clubes" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_ediciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_jornada_equipos" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_jornadas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_pabellones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_participantes" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_sorteos" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_correcciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_correcciones"."partido_id") AS "arbitra_partido_liga"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_correcciones"."partido_id") AS "arbitra_partido_liga")));



CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_puntos" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_puntos"."partido_id") AS "arbitra_partido_liga"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_puntos"."partido_id") AS "arbitra_partido_liga")));



CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_tiempos_muertos" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_tiempos_muertos"."partido_id") AS "arbitra_partido_liga"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_tiempos_muertos"."partido_id") AS "arbitra_partido_liga")));



CREATE POLICY "El organizador o su arbitro lleva el partido" ON "public"."liga_partidos" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos"."id") AS "arbitra_partido_liga"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos"."id") AS "arbitra_partido_liga")));



CREATE POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));



CREATE POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon_items" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));



CREATE POLICY "El personal del club lleva las sesiones" ON "public"."sesiones" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));



CREATE POLICY "El personal del club lleva los partidos" ON "public"."partidos" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));



CREATE POLICY "El personal del club ve las incidencias" ON "public"."incidencias" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club") OR (EXISTS ( SELECT 1
   FROM "public"."operaciones" "o"
  WHERE ("o"."id" = "incidencias"."operacion_id")))));



CREATE POLICY "El personal del club ve los cierres automaticos" ON "public"."historial_cierres_automaticos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));



CREATE POLICY "El sistema registra los cierres automaticos" ON "public"."historial_cierres_automaticos" FOR INSERT TO "app_voleibol" WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("tipo" = 'solicitud'::"text") AND ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['entrenador'::"text", 'tutor'::"text"]) AS "usuario_activo_con_rol"))));



CREATE POLICY "Gestion deportiva o de personas edita plantillas" ON "public"."equipo_deportistas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_editar_plantilla"("equipo_deportistas"."equipo_id") AS "puede_editar_plantilla"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_editar_plantilla"("equipo_deportistas"."equipo_id") AS "puede_editar_plantilla")));



CREATE POLICY "Gestion deportiva o de personas edita posiciones" ON "public"."equipo_deportista_posiciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (EXISTS ( SELECT 1
   FROM "public"."equipo_deportistas" "ed"
  WHERE (("ed"."id" = "equipo_deportista_posiciones"."equipo_deportista_id") AND ( SELECT "public"."puede_editar_plantilla"("ed"."equipo_id") AS "puede_editar_plantilla")))))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (EXISTS ( SELECT 1
   FROM "public"."equipo_deportistas" "ed"
  WHERE (("ed"."id" = "equipo_deportista_posiciones"."equipo_deportista_id") AND ( SELECT "public"."puede_editar_plantilla"("ed"."equipo_id") AS "puede_editar_plantilla"))))));



CREATE POLICY "La gestion deportiva borra eventos" ON "public"."eventos" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva borra partidos" ON "public"."partidos" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva borra sesiones" ON "public"."sesiones" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva cambia la cancelacion" ON "public"."horarios_ocurrencias_canceladas" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva cancela ocurrencias" ON "public"."horarios_ocurrencias_canceladas" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva crea partidos" ON "public"."partidos" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."catalogo_competiciones_proveedor" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."clasificaciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."competiciones" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."equipos" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."evento_canchas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."horarios_planificados" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."partidos_competicion" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."proveedores_competicion" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."temporada_organizadores" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva escribe" ON "public"."temporadas" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "La gestion deportiva modifica eventos" ON "public"."eventos" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo")));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."canchas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."canchas_balones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."catalogo_competiciones_proveedor" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon_items" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."clasificaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."clubes" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."competiciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."configuracion_alertas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."equipos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."escudos_clubes" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."evento_canchas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."eventos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."horarios_ocurrencias_canceladas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."horarios_planificados" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_arbitros_asignaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_clubes" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_ediciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_jornada_equipos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_jornadas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_pabellones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_participantes" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_correcciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_puntos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_tiempos_muertos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_sorteos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."pabellon_checklist_items" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."pabellones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."partidos" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."partidos_competicion" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."patrocinadores" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."proveedores_competicion" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."sesiones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."temporada_organizadores" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."temporadas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Lectura para los usuarios del club" ON "public"."textos_legales" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Los usuarios del club guardan escudos" ON "public"."escudos_clubes" TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));



CREATE POLICY "Operaciones crea tareas" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("tipo" = 'tarea'::"text") AND ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones"))));



CREATE POLICY "Operaciones o secretaria resuelve operaciones" ON "public"."operaciones" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("operaciones"."persona_id") AS "persona_es_de_mi_club")))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("operaciones"."persona_id") AS "persona_es_de_mi_club"))));



CREATE POLICY "Operaciones registra los cambios de responsable" ON "public"."historial_operaciones_responsable" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones")));



CREATE POLICY "Operaciones resuelve las incidencias" ON "public"."incidencias" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones"))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones")));



CREATE POLICY "Operaciones ve el historial de responsables" ON "public"."historial_operaciones_responsable" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones")));



CREATE POLICY "Quien entra en Operaciones ve el resumen" ON "public"."operaciones_resumen_temporada" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones")));



CREATE POLICY "Quien puede reportar abre la incidencia" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("tipo" = 'incidencia'::"text") AND ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ( SELECT "public"."puede_reportar_incidencia"("operaciones"."sesion_id", "operaciones"."partido_id") AS "puede_reportar_incidencia"))));



CREATE POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (EXISTS ( SELECT 1
   FROM "public"."operaciones" "o"
  WHERE (("o"."id" = "incidencias"."operacion_id") AND ("o"."tipo" = 'incidencia'::"text") AND ("o"."creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")))))));



CREATE POLICY "Responder la asistencia propia o de un hijo" ON "public"."asistencias_evento" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."persona_propia_o_a_cargo"("asistencias_evento"."deportista_id") AS "persona_propia_o_a_cargo")));



CREATE POLICY "Se crean sesiones o se materializan" ON "public"."sesiones" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club") OR (EXISTS ( SELECT 1
   FROM "public"."eventos" "e"
  WHERE (("e"."id" = "sesiones"."evento_id") AND ("e"."horario_planificado_id" IS NOT NULL) AND ( SELECT "public"."pertenece_a_equipo"("e"."equipo_id") AS "pertenece_a_equipo"))))));



CREATE POLICY "Se generan alertas sin creador" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("tipo" = 'alerta'::"text") AND ("creador_id" IS NULL) AND ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones"))));



CREATE POLICY "Se materializan las ocurrencias de horario" ON "public"."eventos" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR (("horario_planificado_id" IS NOT NULL) AND (( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club") OR ( SELECT "public"."pertenece_a_equipo"("eventos"."equipo_id") AS "pertenece_a_equipo")))));



CREATE POLICY "Se retira la cancelacion al materializar" ON "public"."horarios_ocurrencias_canceladas" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club") OR (EXISTS ( SELECT 1
   FROM "public"."horarios_planificados" "h"
  WHERE (("h"."id" = "horarios_ocurrencias_canceladas"."horario_planificado_id") AND ( SELECT "public"."pertenece_a_equipo"("h"."equipo_id") AS "pertenece_a_equipo"))))));



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."aceptaciones_textos_legales" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."asistencias_evento" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."canchas_balones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."catalogo_competiciones_proveedor" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."cierres_pabellon" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."cierres_pabellon_items" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."clasificaciones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."competiciones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."configuracion_alertas" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."convocatorias_partido" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."credenciales_usuario" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."escudos_clubes" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."evento_canchas" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."eventos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."historial_cierres_automaticos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."historial_sincronizaciones_competicion" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."intentos_acceso" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_arbitros_asignaciones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_clubes" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_ediciones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_jornada_equipos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_jornadas" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_pabellones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_participantes" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_correcciones" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_puntos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_tiempos_muertos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_sorteos" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."marcadores_partido" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_destinatarios" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_lecturas" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."operaciones_resumen_temporada" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."pabellon_checklist_items" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."partidos_competicion" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."patrocinadores" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."pgmigrations" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."proveedores_competicion" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."sesiones_autenticacion" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."temporada_organizadores" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."textos_legales" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."tokens_credencial" TO "authenticated", "anon" USING (false);



CREATE POLICY "Sin acceso vía PostgREST" ON "public"."visitas_web_publica" TO "authenticated", "anon" USING (false);



CREATE POLICY "Solo admin borra incidencias" ON "public"."incidencias" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "Solo admin borra operaciones" ON "public"."operaciones" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_admin"() AS "es_admin")));



CREATE POLICY "Solo el camino de sistema" ON "public"."credenciales_usuario" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."historial_intentos_acceso_bloqueado" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."intentos_acceso" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."marcadores_partido" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."sesiones_autenticacion" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."tokens_credencial" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Solo el camino de sistema" ON "public"."visitas_web_publica" TO "app_voleibol" USING (( SELECT "public"."app_es_sistema"() AS "app_es_sistema")) WITH CHECK (( SELECT "public"."app_es_sistema"() AS "app_es_sistema"));



CREATE POLICY "Un entrenador borra mensajes propios o sin destino" ON "public"."mensajes_equipo" FOR DELETE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("entrenador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['entrenador'::"text"]) AS "usuario_activo_con_rol") AND (NOT (EXISTS ( SELECT 1
   FROM "public"."mensajes_equipo_destinatarios" "d"
  WHERE ("d"."mensaje_id" = "mensajes_equipo"."id")))))));



CREATE POLICY "Un entrenador de sus equipos edita el mensaje" ON "public"."mensajes_equipo" FOR UPDATE TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("entrenador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (EXISTS ( SELECT 1
   FROM "public"."mensajes_equipo_destinatarios" "d"
  WHERE (("d"."mensaje_id" = "mensajes_equipo"."id") AND ( SELECT "public"."entrena_equipo"("d"."equipo_id") AS "entrena_equipo")))))) WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("entrenador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (EXISTS ( SELECT 1
   FROM "public"."mensajes_equipo_destinatarios" "d"
  WHERE (("d"."mensaje_id" = "mensajes_equipo"."id") AND ( SELECT "public"."entrena_equipo"("d"."equipo_id") AS "entrena_equipo"))))));



CREATE POLICY "Un entrenador publica sus mensajes" ON "public"."mensajes_equipo" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("entrenador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['entrenador'::"text"]) AS "usuario_activo_con_rol"))));



CREATE POLICY "Ver asistencias propias, de su equipo o de su club" ON "public"."asistencias_evento" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."persona_propia_o_a_cargo"("asistencias_evento"."deportista_id") AS "persona_propia_o_a_cargo") OR ( SELECT "public"."entrena_evento"("asistencias_evento"."evento_id") AS "entrena_evento") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("asistencias_evento"."deportista_id") AS "persona_es_de_mi_club"))));



CREATE POLICY "Ver la propia familia" ON "public"."familias" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."familia_propia"("familias"."id") AS "familia_propia"))));



CREATE POLICY "Ver las convocatorias del club" ON "public"."convocatorias_partido" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id"))));



CREATE POLICY "Ver las personas del propio club" ON "public"."personas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id"))));



CREATE POLICY "Ver las plantillas del club" ON "public"."equipo_deportistas" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."equipo_es_de_mi_club"("equipo_deportistas"."equipo_id") AS "equipo_es_de_mi_club")));



CREATE POLICY "Ver las posiciones de las plantillas visibles" ON "public"."equipo_deportista_posiciones" FOR SELECT TO "app_voleibol" USING ((EXISTS ( SELECT 1
   FROM "public"."equipo_deportistas" "ed"
  WHERE ("ed"."id" = "equipo_deportista_posiciones"."equipo_deportista_id"))));



CREATE POLICY "Ver los datos federativos propios o del club si gestiona" ON "public"."datos_federativos_persona" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("persona_id" = ( SELECT "public"."app_persona_id"() AS "app_persona_id")) OR (( SELECT "public"."persona_es_de_mi_club"("datos_federativos_persona"."persona_id") AS "persona_es_de_mi_club") AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Ver los destinatarios del club" ON "public"."mensajes_equipo_destinatarios" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."equipo_es_de_mi_club"("mensajes_equipo_destinatarios"."equipo_id") AS "equipo_es_de_mi_club")));



CREATE POLICY "Ver los hijos de la propia familia" ON "public"."familiares_deportista" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familiares_deportista"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."familia_propia"("familiares_deportista"."familia_id") AS "familia_propia"))));



CREATE POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("entrenador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (EXISTS ( SELECT 1
   FROM "public"."mensajes_equipo_destinatarios" "d"
  WHERE (("d"."mensaje_id" = "mensajes_equipo"."id") AND (( SELECT "public"."entrena_equipo"("d"."equipo_id") AS "entrena_equipo") OR ( SELECT "public"."pertenece_a_equipo"("d"."equipo_id") AS "pertenece_a_equipo"))))) OR (( SELECT "public"."usuario_activo_con_rol"("public"."app_current_user_id"(), ARRAY['entrenador'::"text"]) AS "usuario_activo_con_rol") AND (NOT (EXISTS ( SELECT 1
   FROM "public"."mensajes_equipo_destinatarios" "d"
  WHERE ("d"."mensaje_id" = "mensajes_equipo"."id")))))));



CREATE POLICY "Ver los propios acuses o los del club si gestiona personas" ON "public"."aceptaciones_textos_legales" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("usuario_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND ( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas"))));



CREATE POLICY "Ver los roles del propio club" ON "public"."persona_roles" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id"))));



CREATE POLICY "Ver los tutores de la propia familia" ON "public"."familia_tutores" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."familia_es_de_mi_club"("familia_tutores"."familia_id") AS "familia_es_de_mi_club") AND ( SELECT "public"."familia_propia"("familia_tutores"."familia_id") AS "familia_propia"))));



CREATE POLICY "Ver los usuarios del propio club" ON "public"."usuarios" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ( SELECT "public"."persona_es_de_mi_club"("usuarios"."persona_id") AS "persona_es_de_mi_club")));



CREATE POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ("responsable_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("operaciones"."persona_id") AS "persona_es_de_mi_club")) OR (("tipo" = 'incidencia'::"text") AND ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))));



ALTER TABLE "public"."aceptaciones_textos_legales" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."asistencias_evento" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."auditoria_datos_personales" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."canchas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."canchas_balones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."catalogo_competiciones_proveedor" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."cierres_pabellon" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."cierres_pabellon_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."clasificaciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."clubes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."competiciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."configuracion_alertas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."convocatorias_partido" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."credenciales_usuario" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."datos_bloqueados_persona" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."datos_federativos_persona" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."equipo_deportista_posiciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."equipo_deportistas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."equipos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."escudos_clubes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."evento_canchas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."eventos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."familia_tutores" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."familiares_deportista" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."familias" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_balones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_cancelaciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_cierres_automaticos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_intentos_acceso_bloqueado" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_operaciones_responsable" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_reasignaciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."historial_sincronizaciones_competicion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."horarios_ocurrencias_canceladas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."horarios_planificados" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."incidencias" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."intentos_acceso" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_arbitros_asignaciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_clubes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_ediciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_jornada_equipos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_jornadas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_pabellones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_participantes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_partidos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_partidos_correcciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_partidos_puntos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_partidos_tiempos_muertos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."liga_sorteos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marcadores_partido" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."mensajes_equipo" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."mensajes_equipo_destinatarios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."mensajes_equipo_lecturas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."operaciones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."operaciones_resumen_temporada" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."pabellon_checklist_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."pabellones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."partidos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."partidos_competicion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."patrocinadores" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."persona_roles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."personas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."pgmigrations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proveedores_competicion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sesiones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sesiones_autenticacion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."temporada_organizadores" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."temporadas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."textos_legales" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tokens_credencial" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."usuarios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."visitas_web_publica" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";
GRANT USAGE ON SCHEMA "public" TO "app_voleibol";
GRANT USAGE ON SCHEMA "public" TO "web_publica";
GRANT USAGE ON SCHEMA "public" TO "copia_seguridad";



REVOKE ALL ON FUNCTION "public"."aceptaciones_textos_legales_inmutable"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."aceptaciones_textos_legales_inmutable"() TO "service_role";
GRANT ALL ON FUNCTION "public"."aceptaciones_textos_legales_inmutable"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) TO "service_role";
GRANT ALL ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() TO "service_role";
GRANT ALL ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() TO "service_role";
GRANT ALL ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() TO "service_role";
GRANT ALL ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."app_club_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."app_club_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."app_club_id"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."app_current_user_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."app_current_user_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."app_current_user_id"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."app_es_sistema"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."app_es_sistema"() TO "service_role";
GRANT ALL ON FUNCTION "public"."app_es_sistema"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."app_persona_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."app_persona_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."app_persona_id"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."asignar_entrenador_principal_partido"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."asignar_entrenador_principal_partido"() TO "service_role";
GRANT ALL ON FUNCTION "public"."asignar_entrenador_principal_partido"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."asignar_username_nominal"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."asignar_username_nominal"() TO "service_role";
GRANT ALL ON FUNCTION "public"."asignar_username_nominal"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."auditar_datos_personales"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auditar_datos_personales"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."auditoria_contexto_actual"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auditoria_contexto_actual"() TO "service_role";
GRANT ALL ON FUNCTION "public"."auditoria_contexto_actual"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."auditoria_ocultar_valores"("p_valores" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auditoria_ocultar_valores"("p_valores" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."auditoria_ocultar_valores"("p_valores" "jsonb") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."club_unico_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."club_unico_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."club_unico_id"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() TO "service_role";
GRANT ALL ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."enmascarar_dni"("p_dni" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enmascarar_dni"("p_dni" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."enmascarar_dni"("p_dni" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."entrenadores_activos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."entrenadores_activos"() TO "service_role";
GRANT ALL ON FUNCTION "public"."entrenadores_activos"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."es_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."es_admin"() TO "service_role";
GRANT ALL ON FUNCTION "public"."es_admin"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."es_personal_del_club"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."es_personal_del_club"() TO "service_role";
GRANT ALL ON FUNCTION "public"."es_personal_del_club"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."es_zona_horaria_valida"("p_zona" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."familia_es_de_mi_club"("p_familia_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."familia_es_de_mi_club"("p_familia_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."familia_es_de_mi_club"("p_familia_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."fecha_hoy_club"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fecha_hoy_club"() TO "service_role";
GRANT ALL ON FUNCTION "public"."fecha_hoy_club"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."fijar_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fijar_updated_at"() TO "service_role";
GRANT ALL ON FUNCTION "public"."fijar_updated_at"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."generar_username_nominal"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text", "p_usuario_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generar_username_nominal"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text", "p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."generar_username_nominal"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text", "p_usuario_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."incidencias_balones_pabellones"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."incidencias_balones_pabellones"() TO "service_role";
GRANT ALL ON FUNCTION "public"."incidencias_balones_pabellones"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."persona_es_de_mi_club"("p_persona_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."persona_es_de_mi_club"("p_persona_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."persona_es_de_mi_club"("p_persona_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_acceder_operaciones"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_acceder_operaciones"() TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_acceder_operaciones"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_gestionar_deportivo"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_gestionar_deportivo"() TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_gestionar_deportivo"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_gestionar_personas"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."puede_ver_estadisticas"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_ver_estadisticas"() TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_ver_estadisticas"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."purgar_datos_vencidos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purgar_datos_vencidos"() TO "service_role";
GRANT ALL ON FUNCTION "public"."purgar_datos_vencidos"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."recalcular_username_nominal"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recalcular_username_nominal"() TO "service_role";
GRANT ALL ON FUNCTION "public"."recalcular_username_nominal"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."registrar_cambio_balones"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."registrar_cambio_balones"() TO "service_role";
GRANT ALL ON FUNCTION "public"."registrar_cambio_balones"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."registrar_exportacion_datos"("p_persona_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."registrar_exportacion_datos"("p_persona_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."registrar_exportacion_datos"("p_persona_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."registrar_lectura_dni"("p_persona_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."registrar_lectura_dni"("p_persona_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."registrar_lectura_dni"("p_persona_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."registrar_resolucion_incidencia"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."registrar_resolucion_incidencia"() TO "service_role";
GRANT ALL ON FUNCTION "public"."registrar_resolucion_incidencia"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."temporada_activa_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."temporada_activa_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."temporada_activa_id"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."textos_legales_fijar_hash"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."textos_legales_fijar_hash"() TO "service_role";
GRANT ALL ON FUNCTION "public"."textos_legales_fijar_hash"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."textos_legales_inmutable"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."textos_legales_inmutable"() TO "service_role";
GRANT ALL ON FUNCTION "public"."textos_legales_inmutable"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."ultima_migracion_aplicada"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ultima_migracion_aplicada"() TO "service_role";
GRANT ALL ON FUNCTION "public"."ultima_migracion_aplicada"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."username_nominal_base"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."username_nominal_base"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."username_nominal_base"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."username_nominal_normalizar"("p_texto" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."username_nominal_normalizar"("p_texto" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."username_nominal_normalizar"("p_texto" "text") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."uso_almacenamiento"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."uso_almacenamiento"() TO "service_role";
GRANT ALL ON FUNCTION "public"."uso_almacenamiento"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."validar_entrenador_horario"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validar_entrenador_horario"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenador_horario"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."validar_entrenadores_equipo"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validar_entrenadores_equipo"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_equipo"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."validar_entrenadores_partido"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validar_entrenadores_partido"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_partido"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."validar_entrenadores_sesion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validar_entrenadores_sesion"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_sesion"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."validar_responsable_operacion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validar_responsable_operacion"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_responsable_operacion"() TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") TO "app_voleibol";



REVOKE ALL ON FUNCTION "public"."zona_horaria_club"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."zona_horaria_club"() TO "service_role";
GRANT ALL ON FUNCTION "public"."zona_horaria_club"() TO "app_voleibol";



GRANT ALL ON TABLE "public"."aceptaciones_textos_legales" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."aceptaciones_textos_legales" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."aceptaciones_textos_legales" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."asistencias_evento" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."asistencias_evento" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."asistencias_evento" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."auditoria_datos_personales" TO "service_role";
GRANT SELECT ON TABLE "public"."auditoria_datos_personales" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."auditoria_datos_personales" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."canchas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."canchas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."canchas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."canchas_balones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."canchas_balones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."canchas_balones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."catalogo_competiciones_proveedor" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."catalogo_competiciones_proveedor" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."catalogo_competiciones_proveedor" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."cierres_pabellon" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."cierres_pabellon" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."cierres_pabellon" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."cierres_pabellon_items" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."cierres_pabellon_items" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."cierres_pabellon_items" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."clasificaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."clasificaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."clasificaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."clubes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."clubes" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."clubes" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."competiciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."competiciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."competiciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."configuracion_alertas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."configuracion_alertas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."configuracion_alertas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."convocatorias_partido" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."convocatorias_partido" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."convocatorias_partido" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."credenciales_usuario" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."credenciales_usuario" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."credenciales_usuario" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."datos_bloqueados_persona" TO "service_role";
GRANT SELECT ON TABLE "public"."datos_bloqueados_persona" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."datos_federativos_persona" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."datos_federativos_persona" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."datos_federativos_persona" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."equipo_deportista_posiciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."equipo_deportista_posiciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."equipo_deportista_posiciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."equipo_deportistas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."equipo_deportistas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."equipo_deportistas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."equipos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."equipos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."equipos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."escudos_clubes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."escudos_clubes" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."escudos_clubes" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."evento_canchas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."evento_canchas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."evento_canchas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."eventos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."eventos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."eventos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."familia_tutores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."familia_tutores" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."familia_tutores" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."familiares_deportista" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."familiares_deportista" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."familiares_deportista" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."familias" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."familias" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."familias" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_balones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_balones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_balones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_cancelaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_cancelaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_cancelaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_cierres_automaticos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_cierres_automaticos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_cierres_automaticos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_intentos_acceso_bloqueado" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_intentos_acceso_bloqueado" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_intentos_acceso_bloqueado" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_operaciones_responsable" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_operaciones_responsable" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_operaciones_responsable" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_reasignaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_reasignaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_reasignaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."historial_sincronizaciones_competicion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."historial_sincronizaciones_competicion" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."historial_sincronizaciones_competicion" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."horarios_ocurrencias_canceladas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."horarios_ocurrencias_canceladas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."horarios_ocurrencias_canceladas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."horarios_planificados" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."horarios_planificados" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."horarios_planificados" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."incidencias" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."incidencias" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."incidencias" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."intentos_acceso" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."intentos_acceso" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."intentos_acceso" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_arbitros_asignaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_arbitros_asignaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_arbitros_asignaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_clubes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_clubes" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_clubes" TO "copia_seguridad";



GRANT ALL ON SEQUENCE "public"."liga_clubes_id_seq" TO "service_role";
GRANT SELECT,USAGE ON SEQUENCE "public"."liga_clubes_id_seq" TO "app_voleibol";
GRANT SELECT ON SEQUENCE "public"."liga_clubes_id_seq" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_ediciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_ediciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_ediciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_jornada_equipos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_jornada_equipos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_jornada_equipos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_jornadas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_jornadas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_jornadas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_pabellones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_pabellones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_pabellones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_participantes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_participantes" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_participantes" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_partidos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_partidos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_partidos_correcciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos_correcciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_partidos_correcciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_partidos_puntos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos_puntos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_partidos_puntos" TO "copia_seguridad";



GRANT ALL ON SEQUENCE "public"."liga_partidos_puntos_id_seq" TO "service_role";
GRANT SELECT,USAGE ON SEQUENCE "public"."liga_partidos_puntos_id_seq" TO "app_voleibol";
GRANT SELECT ON SEQUENCE "public"."liga_partidos_puntos_id_seq" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_partidos_tiempos_muertos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos_tiempos_muertos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_partidos_tiempos_muertos" TO "copia_seguridad";



GRANT ALL ON SEQUENCE "public"."liga_partidos_tiempos_muertos_id_seq" TO "service_role";
GRANT SELECT,USAGE ON SEQUENCE "public"."liga_partidos_tiempos_muertos_id_seq" TO "app_voleibol";
GRANT SELECT ON SEQUENCE "public"."liga_partidos_tiempos_muertos_id_seq" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."liga_sorteos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_sorteos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."liga_sorteos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."marcadores_partido" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."marcadores_partido" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."marcadores_partido" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."mensajes_equipo" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."mensajes_equipo" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."mensajes_equipo" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."mensajes_equipo_destinatarios" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."mensajes_equipo_destinatarios" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."mensajes_equipo_destinatarios" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."mensajes_equipo_lecturas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."mensajes_equipo_lecturas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."mensajes_equipo_lecturas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."operaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."operaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."operaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."operaciones_resumen_temporada" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."operaciones_resumen_temporada" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."operaciones_resumen_temporada" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."pabellon_checklist_items" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."pabellon_checklist_items" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."pabellon_checklist_items" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."pabellones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."pabellones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."pabellones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."partidos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."partidos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."partidos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."partidos_competicion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."partidos_competicion" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."partidos_competicion" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."personas" TO "service_role";
GRANT INSERT,DELETE,UPDATE ON TABLE "public"."personas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."personas" TO "copia_seguridad";



GRANT SELECT("id") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("club_id") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("created_at") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("fecha_baja") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("suprimida_en") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("nombre_pila") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("primer_apellido") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("segundo_apellido") ON TABLE "public"."personas" TO "app_voleibol";



GRANT SELECT("nombre") ON TABLE "public"."personas" TO "app_voleibol";



GRANT ALL ON TABLE "public"."usuarios" TO "service_role";
GRANT INSERT,DELETE,UPDATE ON TABLE "public"."usuarios" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."usuarios" TO "copia_seguridad";



GRANT SELECT("id") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("activo") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("created_at") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("persona_id") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("ultimo_login_en") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("username") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT SELECT("debe_cambiar_contrasena") ON TABLE "public"."usuarios" TO "app_voleibol";



GRANT ALL ON TABLE "public"."partidos_detalle" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."partidos_detalle" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."partidos_detalle" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."patrocinadores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."patrocinadores" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."patrocinadores" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."persona_roles" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."persona_roles" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."persona_roles" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."personas_completas" TO "service_role";
GRANT SELECT ON TABLE "public"."personas_completas" TO "copia_seguridad";
GRANT SELECT ON TABLE "public"."personas_completas" TO "app_voleibol";



GRANT ALL ON TABLE "public"."pgmigrations" TO "service_role";
GRANT SELECT ON TABLE "public"."pgmigrations" TO "copia_seguridad";



GRANT ALL ON SEQUENCE "public"."pgmigrations_id_seq" TO "service_role";
GRANT SELECT ON SEQUENCE "public"."pgmigrations_id_seq" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."proveedores_competicion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."proveedores_competicion" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."proveedores_competicion" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."sesiones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."sesiones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."sesiones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."sesiones_autenticacion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."sesiones_autenticacion" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."sesiones_autenticacion" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."sesiones_detalle" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."sesiones_detalle" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."sesiones_detalle" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."temporada_organizadores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."temporada_organizadores" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."temporada_organizadores" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."temporadas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."temporadas" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."temporadas" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."textos_legales" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."textos_legales" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."textos_legales" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."tokens_credencial" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."tokens_credencial" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."tokens_credencial" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."usuarios_completos" TO "service_role";
GRANT SELECT ON TABLE "public"."usuarios_completos" TO "copia_seguridad";
GRANT SELECT ON TABLE "public"."usuarios_completos" TO "app_voleibol";



GRANT ALL ON TABLE "public"."visitas_web_publica" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."visitas_web_publica" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."visitas_web_publica" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_clasificaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_clasificaciones" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_clasificaciones" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_clasificaciones" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_club" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_club" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_club" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_club" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_equipos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_equipos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_equipos" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_equipos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_escudos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_escudos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_escudos" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_escudos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_partidos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_partidos" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_partidos" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_partidos" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_partidos_competicion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_partidos_competicion" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_partidos_competicion" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_partidos_competicion" TO "copia_seguridad";



GRANT ALL ON TABLE "public"."web_publica_patrocinadores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."web_publica_patrocinadores" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."web_publica_patrocinadores" TO "web_publica";
GRANT SELECT ON TABLE "public"."web_publica_patrocinadores" TO "copia_seguridad";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT,USAGE ON SEQUENCES TO "app_voleibol";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT ON SEQUENCES TO "copia_seguridad";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "app_voleibol";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO "app_voleibol";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT ON TABLES TO "copia_seguridad";







