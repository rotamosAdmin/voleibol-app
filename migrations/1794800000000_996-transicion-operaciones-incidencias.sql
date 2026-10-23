-- Up Migration

-- Techdebt #996: operaciones es la única fuente del estado, la descripción,
-- la ubicación, las fechas y quién reporta y resuelve una incidencia;
-- incidencias se queda con lo propio (tipo, foto, balones) y operacion_id
-- (mismo valor que su id). Reparto en docs/DATABASE.md §«Operaciones e
-- incidencias».

-- 1. Diagnóstico: cuántas filas tienen una copia distinta en operaciones.
--    El trigger de copia solo se disparaba al cambiar el estado, así que la
--    copia buena es la de incidencias.
DO $$
declare
  v record;
  v_sin_detalle integer;
begin
  select
    count(*) filter (where i.estado is distinct from o.estado) as estado,
    count(*) filter (where i.descripcion is distinct from o.descripcion) as descripcion,
    count(*) filter (where i.sesion_id is distinct from o.sesion_id) as sesion_id,
    count(*) filter (where i.partido_id is distinct from o.partido_id) as partido_id,
    count(*) filter (where i.pabellon_id is distinct from o.pabellon_id) as pabellon_id,
    count(*) filter (where i.cancha_id is distinct from o.cancha_id) as cancha_id,
    count(*) filter (where i.resuelta_en is distinct from o.resuelta_en) as resuelta_en,
    count(*) filter (where i.resuelta_por is distinct from o.resuelta_por) as resuelta_por,
    count(*) filter (where i.fecha_hora is distinct from o.fecha_hora) as fecha_hora,
    count(*) filter (where i.reportado_por is distinct from o.creador_id) as reportado_por
    into v
    from incidencias i
    join operaciones o on o.id = i.operacion_id;

  raise notice 'Techdebt #996 — incidencias cuya copia en operaciones difiere (se corrige con el valor de incidencias): estado %, descripcion %, sesion_id %, partido_id %, pabellon_id %, cancha_id %, resuelta_en %, resuelta_por %, fecha_hora %, reportado_por %',
    v.estado, v.descripcion, v.sesion_id, v.partido_id, v.pabellon_id, v.cancha_id, v.resuelta_en, v.resuelta_por, v.fecha_hora, v.reportado_por;

  select count(*) into v_sin_detalle
    from operaciones o
   where o.tipo = 'incidencia'
     and not exists (select 1 from incidencias i where i.operacion_id = o.id);
  raise notice 'Techdebt #996 — operaciones de tipo incidencia sin fila en incidencias (no se tocan): %', v_sin_detalle;
end;
$$;

-- 2. Backfill: operaciones toma el valor de incidencias donde difiere.
UPDATE "public"."operaciones" o
   SET estado = i.estado,
       descripcion = i.descripcion,
       sesion_id = i.sesion_id,
       partido_id = i.partido_id,
       pabellon_id = i.pabellon_id,
       cancha_id = i.cancha_id,
       resuelta_en = i.resuelta_en,
       resuelta_por = CASE WHEN o.resuelta_por IS NULL THEN NULL ELSE i.resuelta_por END,
       fecha_hora = i.fecha_hora,
       creador_id = CASE WHEN o.creador_id IS NULL THEN NULL ELSE i.reportado_por END
  FROM "public"."incidencias" i
 WHERE o.id = i.operacion_id
   AND (i.estado, i.descripcion, i.sesion_id, i.partido_id, i.pabellon_id, i.cancha_id, i.resuelta_en, i.resuelta_por, i.fecha_hora, i.reportado_por)
       IS DISTINCT FROM
       (o.estado, o.descripcion, o.sesion_id, o.partido_id, o.pabellon_id, o.cancha_id, o.resuelta_en, o.resuelta_por, o.fecha_hora, o.creador_id);

-- 3. Fuera los triggers de copia. El borrado ya va en cascada de
--    operaciones a incidencias (incidencias_operacion_id_fkey).
DROP TRIGGER "al_crear_incidencia_generar_operacion" ON "public"."incidencias";
DROP TRIGGER "al_cambiar_estado_incidencia" ON "public"."incidencias";
DROP TRIGGER "al_borrar_incidencia_borrar_operacion" ON "public"."incidencias";
DROP FUNCTION "public"."crear_operacion_para_incidencia"();
DROP FUNCTION "public"."borrar_operacion_de_incidencia"();

-- 4. resuelta_en / resuelta_por de una incidencia, al cambiar el estado de
--    su operación (manual o automático según app.origen_incidencia).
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

CREATE TRIGGER "al_cambiar_estado_incidencia" BEFORE UPDATE ON "public"."operaciones" FOR EACH ROW WHEN ((("new"."tipo" = 'incidencia'::"text") AND ("new"."estado" IS DISTINCT FROM "old"."estado"))) EXECUTE FUNCTION "public"."registrar_resolucion_incidencia"();

-- 5. Alta de una incidencia en un solo sitio: operación + detalle.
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
REVOKE ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text") TO "app_voleibol";

-- 6. RLS. El personal del club sigue viendo todas las incidencias, ahora
--    también su operación; quien la reporta ve la suya a través de la
--    operación que creó.
DROP POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones";
CREATE POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ("responsable_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("operaciones"."persona_id") AS "persona_es_de_mi_club")) OR (("tipo" = 'incidencia'::"text") AND ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club"))));

DROP POLICY "El personal del club ve las incidencias" ON "public"."incidencias";
CREATE POLICY "El personal del club ve las incidencias" ON "public"."incidencias" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club") OR (EXISTS ( SELECT 1
   FROM "public"."operaciones" "o"
  WHERE ("o"."id" = "incidencias"."operacion_id")))));

DROP POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias";
CREATE POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (EXISTS ( SELECT 1
   FROM "public"."operaciones" "o"
  WHERE (("o"."id" = "incidencias"."operacion_id") AND ("o"."tipo" = 'incidencia'::"text") AND ("o"."creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")))))));

-- 7. Funciones que leían o escribían las columnas duplicadas.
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

-- 8. Restricciones e índices que dependían de las columnas duplicadas. Las
--    de ubicación ya están en operaciones (operacion_incidencia_*); la
--    unicidad de las de balones y su cancha las garantiza
--    sincronizar_incidencia_balones(), que es la única que las escribe.
DROP INDEX "public"."incidencias_balones_partido_idx";
DROP INDEX "public"."incidencias_balones_sesion_origen_idx";
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_balones_coherentes";
ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_balones_coherentes" CHECK (((("origen_balones" IS NULL) AND ("tipo_balon" IS NULL) AND ("balones_faltantes" IS NULL)) OR (("origen_balones" = ANY (ARRAY['inicio'::"text", 'fin'::"text", 'partido'::"text"])) AND ("tipo_balon" IS NOT NULL) AND ("balones_faltantes" > 0) AND ("tipo" = 'material'::"text"))));
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencia_max_un_origen";
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencia_tiene_ubicacion";
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_estado_check";

-- 9. Fuera las columnas duplicadas (con ellas, sus índices y claves foráneas).
ALTER TABLE "public"."incidencias"
  DROP COLUMN "estado",
  DROP COLUMN "descripcion",
  DROP COLUMN "sesion_id",
  DROP COLUMN "partido_id",
  DROP COLUMN "pabellon_id",
  DROP COLUMN "cancha_id",
  DROP COLUMN "resuelta_en",
  DROP COLUMN "resuelta_por",
  DROP COLUMN "fecha_hora",
  DROP COLUMN "reportado_por";

-- Down Migration

ALTER TABLE "public"."incidencias"
  ADD COLUMN "sesion_id" "uuid",
  ADD COLUMN "partido_id" "uuid",
  ADD COLUMN "descripcion" "text",
  ADD COLUMN "estado" "text" DEFAULT 'abierta'::"text",
  ADD COLUMN "reportado_por" "uuid",
  ADD COLUMN "fecha_hora" timestamp with time zone DEFAULT "now"(),
  ADD COLUMN "pabellon_id" "uuid",
  ADD COLUMN "cancha_id" "uuid",
  ADD COLUMN "resuelta_en" timestamp with time zone,
  ADD COLUMN "resuelta_por" "uuid";

UPDATE "public"."incidencias" i
   SET estado = o.estado,
       descripcion = o.descripcion,
       sesion_id = o.sesion_id,
       partido_id = o.partido_id,
       pabellon_id = o.pabellon_id,
       cancha_id = o.cancha_id,
       resuelta_en = o.resuelta_en,
       resuelta_por = o.resuelta_por,
       fecha_hora = o.fecha_hora,
       reportado_por = o.creador_id
  FROM "public"."operaciones" o
 WHERE o.id = i.operacion_id;

ALTER TABLE "public"."incidencias" ALTER COLUMN "estado" SET NOT NULL;
ALTER TABLE "public"."incidencias" ALTER COLUMN "fecha_hora" SET NOT NULL;
ALTER TABLE "public"."incidencias" ADD CONSTRAINT "incidencia_max_un_origen" CHECK ((NOT (("sesion_id" IS NOT NULL) AND ("partido_id" IS NOT NULL))));
ALTER TABLE "public"."incidencias" ADD CONSTRAINT "incidencia_tiene_ubicacion" CHECK ((("sesion_id" IS NOT NULL) OR ("partido_id" IS NOT NULL) OR ("pabellon_id" IS NOT NULL)));
ALTER TABLE "public"."incidencias" ADD CONSTRAINT "incidencias_estado_check" CHECK (("estado" = ANY (ARRAY['abierta'::"text", 'resuelta'::"text"])));
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_balones_coherentes";
ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_balones_coherentes" CHECK (((("origen_balones" IS NULL) AND ("tipo_balon" IS NULL) AND ("balones_faltantes" IS NULL)) OR (("origen_balones" = ANY (ARRAY['inicio'::"text", 'fin'::"text", 'partido'::"text"])) AND ("tipo_balon" IS NOT NULL) AND ("balones_faltantes" > 0) AND ("cancha_id" IS NOT NULL) AND ("tipo" = 'material'::"text"))));

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_reportado_por_fkey" FOREIGN KEY ("reportado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_resuelta_por_fkey" FOREIGN KEY ("resuelta_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."incidencias"
    ADD CONSTRAINT "incidencias_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE;

CREATE INDEX "idx_incidencias_cancha_id" ON "public"."incidencias" USING "btree" ("cancha_id");
CREATE INDEX "idx_incidencias_pabellon_id" ON "public"."incidencias" USING "btree" ("pabellon_id");
CREATE INDEX "idx_incidencias_partido_id" ON "public"."incidencias" USING "btree" ("partido_id");
CREATE INDEX "idx_incidencias_reportado_por" ON "public"."incidencias" USING "btree" ("reportado_por");
CREATE INDEX "idx_incidencias_resuelta_por" ON "public"."incidencias" USING "btree" ("resuelta_por");
CREATE INDEX "idx_incidencias_sesion_id" ON "public"."incidencias" USING "btree" ("sesion_id");
CREATE UNIQUE INDEX "incidencias_balones_partido_idx" ON "public"."incidencias" USING "btree" ("partido_id") WHERE (("origen_balones" IS NOT NULL) AND ("partido_id" IS NOT NULL));
CREATE UNIQUE INDEX "incidencias_balones_sesion_origen_idx" ON "public"."incidencias" USING "btree" ("sesion_id", "origen_balones") WHERE (("origen_balones" IS NOT NULL) AND ("sesion_id" IS NOT NULL));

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
          where i.sesion_id = s.id and i.origen_balones = 'inicio' and i.estado = 'abierta'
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
        where i.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones = 'inicio' and i.estado = 'abierta'
      ), 0)
    + coalesce((
        select sum(i.balones_faltantes)
        from incidencias i
        where i.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones in ('fin', 'partido') and i.estado = 'resuelta'
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

ALTER FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."incidencias_balones_pabellones"() RETURNS TABLE("id" "uuid", "pabellon_id" "uuid", "cancha_id" "uuid", "tipo_balon" "text", "balones_faltantes" integer, "origen_balones" "text", "estado" "text", "descripcion" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select i.id, i.pabellon_id, i.cancha_id, i.tipo_balon, i.balones_faltantes, i.origen_balones, i.estado,
         i.descripcion, i.fecha_hora
    from incidencias i
   where i.origen_balones is not null
     and app_current_user_id() is not null
     and (i.estado = 'abierta' or i.origen_balones in ('fin', 'partido'));
$$;

ALTER FUNCTION "public"."incidencias_balones_pabellones"() OWNER TO "postgres";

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
  -- incidencias.sesion_id la borraría físicamente en cuanto se borre la
  -- sesión (sin pasar nunca por 'resuelta' ni quedar disponible para el
  -- email de "conflicto resuelto"). Se desvincula de la sesión y se
  -- reasocia a la cancha/pabellón (como una incidencia general) para que
  -- sobreviva al borrado.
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
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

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

ALTER FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") OWNER TO "postgres";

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

ALTER FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() OWNER TO "postgres";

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

ALTER FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") OWNER TO "postgres";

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
            where i.partido_id = p.id and i.tipo = 'conflicto_horario' and i.estado = 'abierta'
         )
       )
  loop
    perform recalcular_conflicto_partido(v_partido_id);
  end loop;
end;
$$;

ALTER FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") OWNER TO "postgres";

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
            WHERE i.operacion_id = o.id AND (i.foto_ruta IS NOT NULL OR i.estado <> 'resuelta')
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

    UPDATE incidencias
       SET reportado_por = NULL, resuelta_por = NULL
     WHERE estado = 'resuelta' AND coalesce(resuelta_en, fecha_hora) < v_limite_temporadas
       AND (reportado_por IS NOT NULL OR resuelta_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('incidencias', v_n);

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

CREATE OR REPLACE FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_actual record;
  v_id uuid;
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

  select i.id, i.estado, i.balones_faltantes
    into v_actual
    from incidencias i
   where i.origen_balones = p_origen
     and ((p_sesion_id is not null and i.sesion_id = p_sesion_id)
       or (p_partido_id is not null and i.partido_id = p_partido_id));

  if coalesce(p_faltantes, 0) <= 0 then
    if found and v_actual.estado = 'abierta' then
      delete from incidencias where id = v_actual.id;
    end if;
    return null;
  end if;

  if not found then
    insert into incidencias (sesion_id, partido_id, pabellon_id, cancha_id, tipo, descripcion, reportado_por,
                             tipo_balon, balones_faltantes, origen_balones)
    values (p_sesion_id, p_partido_id, p_pabellon_id, p_cancha_id, 'material', p_descripcion, v_reportado_por,
            p_tipo_balon, p_faltantes, p_origen)
    returning id into v_id;
    return v_id;
  end if;

  if v_actual.balones_faltantes is distinct from p_faltantes then
    update incidencias
       set balones_faltantes = p_faltantes,
           tipo_balon = p_tipo_balon,
           cancha_id = p_cancha_id,
           pabellon_id = p_pabellon_id,
           descripcion = p_descripcion,
           estado = 'abierta'
     where id = v_actual.id;
    -- `registrar_resolucion_incidencia()` solo copia la descripción a la
    -- operación cuando cambia el estado.
    update operaciones set descripcion = p_descripcion where id = v_actual.id;
  end if;
  return null;
end;
$$;

ALTER FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") OWNER TO "postgres";

DROP POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias";
DROP POLICY "El personal del club ve las incidencias" ON "public"."incidencias";
CREATE POLICY "El personal del club ve las incidencias" ON "public"."incidencias" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("reportado_por" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ( SELECT "public"."es_personal_del_club"() AS "es_personal_del_club")));
CREATE POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias" FOR INSERT TO "app_voleibol" WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("reportado_por" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) AND ( SELECT "public"."puede_reportar_incidencia"("incidencias"."sesion_id", "incidencias"."partido_id") AS "puede_reportar_incidencia"))));
DROP POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones";
CREATE POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones" FOR SELECT TO "app_voleibol" USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("creador_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ("responsable_id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones") OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND ( SELECT "public"."persona_es_de_mi_club"("operaciones"."persona_id") AS "persona_es_de_mi_club"))));

DROP FUNCTION "public"."crear_incidencia"("p_tipo" "text", "p_descripcion" "text", "p_reportado_por" "uuid", "p_sesion_id" "uuid", "p_partido_id" "uuid", "p_pabellon_id" "uuid", "p_cancha_id" "uuid", "p_foto_ruta" "text", "p_foto_error" "text", "p_tipo_balon" "text", "p_balones_faltantes" integer, "p_origen_balones" "text");

DROP TRIGGER "al_cambiar_estado_incidencia" ON "public"."operaciones";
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

  if new.operacion_id is not null then
    update operaciones
       set estado = new.estado,
           descripcion = new.descripcion,
           sesion_id = new.sesion_id,
           partido_id = new.partido_id,
           pabellon_id = new.pabellon_id,
           cancha_id = new.cancha_id,
           resuelta_en = new.resuelta_en,
           resuelta_por = new.resuelta_por
     where id = new.operacion_id;
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."registrar_resolucion_incidencia"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."crear_operacion_para_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.operacion_id is not null then
    return new;
  end if;

  insert into operaciones (
    id, tipo, estado, area_responsable, creador_id, fecha_hora,
    resuelta_en, resuelta_por, descripcion, sesion_id, partido_id,
    pabellon_id, cancha_id
  ) values (
    new.id, 'incidencia', new.estado, 'Administración', new.reportado_por, new.fecha_hora,
    new.resuelta_en, new.resuelta_por, new.descripcion, new.sesion_id, new.partido_id,
    new.pabellon_id, new.cancha_id
  );

  new.operacion_id := new.id;
  return new;
end;
$$;

ALTER FUNCTION "public"."crear_operacion_para_incidencia"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() TO "service_role";
GRANT ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() TO "app_voleibol";

CREATE OR REPLACE FUNCTION "public"."borrar_operacion_de_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  delete from operaciones where id = old.operacion_id;
  return old;
end;
$$;

ALTER FUNCTION "public"."borrar_operacion_de_incidencia"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() TO "service_role";
GRANT ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() TO "app_voleibol";

CREATE TRIGGER "al_borrar_incidencia_borrar_operacion" AFTER DELETE ON "public"."incidencias" FOR EACH ROW EXECUTE FUNCTION "public"."borrar_operacion_de_incidencia"();
CREATE TRIGGER "al_cambiar_estado_incidencia" BEFORE UPDATE ON "public"."incidencias" FOR EACH ROW WHEN (("new"."estado" IS DISTINCT FROM "old"."estado")) EXECUTE FUNCTION "public"."registrar_resolucion_incidencia"();
CREATE TRIGGER "al_crear_incidencia_generar_operacion" BEFORE INSERT ON "public"."incidencias" FOR EACH ROW EXECUTE FUNCTION "public"."crear_operacion_para_incidencia"();
