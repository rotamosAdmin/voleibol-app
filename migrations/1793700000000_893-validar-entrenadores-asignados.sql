-- Up Migration

-- Techdebt #893: una columna «entrenador» o «responsable» solo admite un
-- usuario activo con el rol adecuado. Las Server Actions reciben el id del
-- navegador y las funciones SECURITY DEFINER comprobaban quién asigna, no a
-- quién. Los triggers validan solo las escrituras nuevas (al insertar o al
-- cambiar la columna): una fila existente cuyo entrenador se desactivó sigue
-- funcionando y no se toca.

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
REVOKE ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."usuario_activo_con_rol"("p_usuario_id" "uuid", "p_roles" "text"[]) TO "app_voleibol";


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
REVOKE ALL ON FUNCTION "public"."validar_entrenadores_equipo"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_equipo"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_equipo"() TO "app_voleibol";

CREATE OR REPLACE TRIGGER "validar_entrenadores_equipo" BEFORE INSERT OR UPDATE OF "entrenador_principal_id", "entrenador_secundario_id" ON "public"."equipos" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_equipo"();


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
REVOKE ALL ON FUNCTION "public"."validar_entrenador_horario"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."validar_entrenador_horario"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenador_horario"() TO "app_voleibol";

CREATE OR REPLACE TRIGGER "validar_entrenador_horario" BEFORE INSERT OR UPDATE OF "entrenador_habitual_id" ON "public"."horarios_planificados" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenador_horario"();


-- Solo en UPDATE: al insertar, la sesión hereda el entrenador habitual de su
-- horario (generarSesiones) o es la de quien crea el entrenamiento puntual
-- (crear_entrenamiento_puntual, que ya comprueba su permiso). Al cambiar, se
-- acepta también ese valor heredado: la sincronización con el horario no
-- puede fallar porque su entrenador se desactivara después de asignarlo.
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
REVOKE ALL ON FUNCTION "public"."validar_entrenadores_sesion"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_sesion"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_sesion"() TO "app_voleibol";

CREATE OR REPLACE TRIGGER "validar_entrenadores_sesion" BEFORE UPDATE OF "entrenador_asignado_id", "entrenador_real_id" ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_sesion"();


-- `entrenador_id` acepta también el principal del equipo, que es de donde lo
-- hereda (al_crear_partido_asignar_principal, que se ejecuta antes por orden
-- alfabético, y al_cambiar_principal_equipo_actualizar_partidos).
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
REVOKE ALL ON FUNCTION "public"."validar_entrenadores_partido"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_partido"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_entrenadores_partido"() TO "app_voleibol";

CREATE OR REPLACE TRIGGER "validar_entrenadores_partido" BEFORE INSERT OR UPDATE OF "entrenador_id", "entrenador_real_id" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."validar_entrenadores_partido"();


-- Los mismos roles que ofrece el selector de responsable de Operaciones:
-- quien tiene acceso a la bandeja (lib/auth/permisos.ts, `accederOperaciones`).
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
REVOKE ALL ON FUNCTION "public"."validar_responsable_operacion"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."validar_responsable_operacion"() TO "service_role";
GRANT ALL ON FUNCTION "public"."validar_responsable_operacion"() TO "app_voleibol";

CREATE OR REPLACE TRIGGER "validar_responsable_operacion" BEFORE INSERT OR UPDATE OF "responsable_id" ON "public"."operaciones" FOR EACH ROW EXECUTE FUNCTION "public"."validar_responsable_operacion"();


-- reasignar_*: el mismo criterio que el trigger, con su propio mensaje.
-- Volver al entrenador asignado (o pasar null) deshace la reasignación y se
-- admite siempre.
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


-- Down Migration

DROP TRIGGER IF EXISTS "validar_responsable_operacion" ON "public"."operaciones";
DROP TRIGGER IF EXISTS "validar_entrenadores_partido" ON "public"."partidos";
DROP TRIGGER IF EXISTS "validar_entrenadores_sesion" ON "public"."sesiones";
DROP TRIGGER IF EXISTS "validar_entrenador_horario" ON "public"."horarios_planificados";
DROP TRIGGER IF EXISTS "validar_entrenadores_equipo" ON "public"."equipos";
DROP FUNCTION IF EXISTS "public"."validar_responsable_operacion"();
DROP FUNCTION IF EXISTS "public"."validar_entrenadores_partido"();
DROP FUNCTION IF EXISTS "public"."validar_entrenadores_sesion"();
DROP FUNCTION IF EXISTS "public"."validar_entrenador_horario"();
DROP FUNCTION IF EXISTS "public"."validar_entrenadores_equipo"();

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

  update partidos set entrenador_real_id = v_nuevo_real where id = p_partido_id;

  if coalesce(v_real, v_asignado) is distinct from coalesce(v_nuevo_real, v_asignado) then
    insert into historial_reasignaciones (partido_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_partido_id, v_equipo_id, coalesce(v_real, v_asignado), coalesce(v_nuevo_real, v_asignado), app_current_user_id());
  end if;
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

  if not (puede_gestionar_deportivo() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_segundo) then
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

DROP FUNCTION IF EXISTS "public"."usuario_activo_con_rol"("uuid", "text"[]);
