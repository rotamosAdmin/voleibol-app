-- ============================================================
-- Feature #1 (ampliación): fecha y autor de cierre en incidencias
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/1-borrado-entrenam-punt).
--
-- Qué hace:
--   Nuevas columnas en incidencias: resuelta_en (timestamptz) y
--   resuelta_por (uuid, FK a perfiles, ON DELETE SET NULL). Nuevo trigger
--   BEFORE UPDATE al_cambiar_estado_incidencia -> función
--   registrar_resolucion_incidencia(): cuando estado pasa a 'resuelta',
--   fija resuelta_en = now() y resuelta_por según de dónde venga el
--   cambio (mismo patrón que ya usa registrar_cambio_balones() /
--   app.origen_cambio para historial_balones, aquí con su propia variable
--   de sesión app.origen_incidencia):
--     - 'automatico' (puesto por las RPC de resolución) -> resuelta_por = null.
--     - cualquier otro caso (el toggle manual de /admin/incidencias, que no
--       toca esa variable) -> resuelta_por = auth.uid() (el admin que la
--       marcó resuelta a mano).
--   Si estado vuelve a 'abierta' (reabrir), limpia ambos campos.
--
--   Para que el trigger distinga correctamente, las tres RPC que resuelven
--   incidencias como efecto colateral (no por un clic manual del admin en
--   /admin/incidencias) ahora marcan `perform
--   set_config('app.origen_incidencia', 'automatico', true)` antes de
--   tocar `incidencias`: cancelar_entrenamiento(), borrar_horario_recurrente()
--   y borrar_entrenamiento_puntual() (v4 — las dos primeras no cambian nada
--   más respecto a su versión ya desplegada; solo se añade esa línea).
--
-- Seguro de re-ejecutar: columnas con IF NOT EXISTS, constraint envuelta en
-- una comprobación de pg_constraint, funciones y trigger con CREATE OR
-- REPLACE. Envuelto en una transacción — si cualquier sentencia falla, no
-- se aplica nada.
-- ============================================================

begin;

alter table "public"."incidencias"
  add column if not exists "resuelta_en" timestamp with time zone,
  add column if not exists "resuelta_por" uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'incidencias_resuelta_por_fkey'
  ) then
    alter table "public"."incidencias"
      add constraint "incidencias_resuelta_por_fkey"
      foreign key ("resuelta_por") references "public"."perfiles"("id") on delete set null;
  end if;
end $$;

create or replace function "public"."registrar_resolucion_incidencia"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_origen text := coalesce(current_setting('app.origen_incidencia', true), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else auth.uid() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$$;

alter function "public"."registrar_resolucion_incidencia"() owner to "postgres";

grant all on function "public"."registrar_resolucion_incidencia"() to "anon";
grant all on function "public"."registrar_resolucion_incidencia"() to "authenticated";
grant all on function "public"."registrar_resolucion_incidencia"() to "service_role";

create or replace trigger "al_cambiar_estado_incidencia"
  before update on "public"."incidencias"
  for each row
  when (new.estado is distinct from old.estado)
  execute function "public"."registrar_resolucion_incidencia"();

create or replace function "public"."cancelar_entrenamiento"("p_sesion_id" "uuid") returns table("incidencia_id" "uuid")
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_entrenador_real uuid;
  v_estado_actual text;
  v_cancha_id uuid;
  v_otra record;
begin
  select entrenador_real_id, estado, cancha_id
    into v_entrenador_real, v_estado_actual, v_cancha_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if not (es_admin() or v_entrenador_real = auth.uid()) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  update sesiones
     set estado = 'cancelada',
         conflicto_aviso = null
   where id = p_sesion_id;

  perform set_config('app.origen_incidencia', 'automatico', true);

  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

alter function "public"."cancelar_entrenamiento"("p_sesion_id" "uuid") owner to "postgres";

create or replace function "public"."borrar_horario_recurrente"("p_horario_id" "uuid") returns table("incidencia_id" "uuid")
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar horarios recurrentes';
  end if;

  select cancha_id into v_cancha_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario recurrente no encontrado';
  end if;

  delete from horarios_recurrentes where id = p_horario_id;

  perform set_config('app.origen_incidencia', 'automatico', true);

  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

alter function "public"."borrar_horario_recurrente"("p_horario_id" "uuid") owner to "postgres";

create or replace function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") returns table("incidencia_id" "uuid")
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_recurrente_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.cancha_id, s.horario_recurrente_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_cancha_id, v_horario_recurrente_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    join canchas c on c.id = s.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_recurrente_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario recurrente';
  end if;

  perform set_config('app.origen_incidencia', 'automatico', true);

  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  delete from sesiones where id = p_sesion_id;

  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

alter function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") owner to "postgres";

grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "anon";
grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "authenticated";
grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "service_role";

commit;
