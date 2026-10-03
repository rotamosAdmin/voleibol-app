-- Up Migration

-- Feature #587: entrenador responsable de un partido, gestionado igual que
-- en los entrenamientos (sesiones.entrenador_asignado_id/entrenador_real_id).
-- `partidos.entrenador_id` sigue siendo el entrenador asignado (el principal
-- del equipo por defecto) y `entrenador_real_id` es quién lo lleva tras una
-- reasignación — `NULL` = lo lleva el asignado. El responsable efectivo es
-- siempre coalesce(entrenador_real_id, entrenador_id).
ALTER TABLE "public"."partidos" ADD COLUMN "entrenador_real_id" "uuid";

ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_entrenador_real_id_fkey"
    FOREIGN KEY ("entrenador_real_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

-- Las reasignaciones de partidos se auditan en la misma tabla que las de
-- sesiones (aparecen en /admin/reasignaciones y en la ficha del entrenador).
ALTER TABLE "public"."historial_reasignaciones" ADD COLUMN "partido_id" "uuid";

ALTER TABLE "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_partido_id_fkey"
    FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;

ALTER TABLE "public"."historial_reasignaciones"
    ADD CONSTRAINT "historial_reasignaciones_max_un_origen"
    CHECK ((NOT (("sesion_id" IS NOT NULL) AND ("partido_id" IS NOT NULL))));


-- Un partido nuevo sin entrenador (sincronizado desde una competición, o
-- alta manual sin elegir ninguno) queda asignado al principal del equipo.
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

CREATE OR REPLACE TRIGGER "al_crear_partido_asignar_principal" BEFORE INSERT ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."asignar_entrenador_principal_partido"();


-- Partido con el que `p_partido_id` se solapa para su mismo responsable
-- efectivo (o NULL si no hay ninguno). Cada partido ocupa una franja fija de
-- 120 minutos desde su inicio — misma estimación que lib/duracionPartido.ts
-- (un partido no guarda eventos.duracion_minutos). Solo partido contra
-- partido: los entrenamientos no intervienen (decisión de la #587). Los
-- estados que cuentan son los que todavía van a jugarse en esa fecha.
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
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
  order by eo.fecha_hora
  limit 1;
$$;

ALTER FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") OWNER TO "postgres";


-- Abre o resuelve la incidencia `conflicto_horario` de un partido según
-- partido_en_conflicto_entrenador(). Solo abre incidencias para partidos
-- futuros (un solape ya pasado no es accionable); resolver sí resuelve
-- cualquiera abierta que ya no tenga solape. El cierre se marca como
-- automático (registrar_resolucion_incidencia()) restaurando después el
-- valor previo de app.origen_incidencia, para no contaminar el resto de la
-- transacción. Los emails (alta/resolución) los envía el código de la
-- aplicación — lib/partidos/conflictosPartido.ts.
CREATE OR REPLACE FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_fecha_hora timestamptz;
  v_otro uuid;
  v_tiene_abierta boolean;
  v_texto_otro text;
  v_origen_previo text;
begin
  select e.fecha_hora
    into v_fecha_hora
    from partidos p
    join eventos e on e.id = p.evento_id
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
    select eq.nombre || ' vs ' || o.rival || ' a las ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
      into v_texto_otro
      from partidos o
      join eventos eo on eo.id = o.evento_id
      join equipos eq on eq.id = eo.equipo_id
     where o.id = v_otro;

    insert into incidencias (partido_id, tipo, descripcion, reportado_por, estado)
    values (
      p_partido_id,
      'conflicto_horario',
      'El entrenador que lleva este partido tiene otro partido que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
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


-- Recalcula todos los partidos del responsable `p_entrenador_id`: los
-- futuros que pueden solaparse, más cualquiera con una incidencia de
-- conflicto todavía abierta (para poder resolverla).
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


-- Cualquier cambio que pueda crear o deshacer un solape (alta, borrado,
-- cambio de entrenador asignado/real o de estado) recalcula el responsable
-- anterior, el nuevo y el propio partido (este último cubre el caso de
-- quedarse sin responsable, que no recorre ningún entrenador).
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

CREATE OR REPLACE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();


-- Mover la fecha/hora de un partido (edición del admin o sincronización)
-- también puede crear o deshacer un solape.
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

CREATE OR REPLACE TRIGGER "al_mover_evento_partido_recalcular_conflictos" AFTER UPDATE OF "fecha_hora" ON "public"."eventos" FOR EACH ROW WHEN ((("new"."tipo" = 'partido'::"text") AND ("new"."fecha_hora" IS DISTINCT FROM "old"."fecha_hora"))) EXECUTE FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"();


-- Si cambia el principal de un equipo, sus partidos futuros no
-- finalizados/cancelados que no se han reasignado y que seguían con el
-- principal anterior (o sin entrenador) pasan al nuevo. Un entrenador
-- elegido a mano por el admin distinto del principal no se toca.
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

CREATE OR REPLACE TRIGGER "al_cambiar_principal_equipo_actualizar_partidos" AFTER UPDATE OF "entrenador_principal_id" ON "public"."equipos" FOR EACH ROW WHEN (("new"."entrenador_principal_id" IS DISTINCT FROM "old"."entrenador_principal_id")) EXECUTE FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"();


-- Reasignación de un partido — mismo criterio que reasignar_sesion(): la
-- pueden hacer el admin, el asignado, quien lo lleva ahora y el principal o
-- segundo del equipo; nunca sobre un partido cancelado. Reasignar al propio
-- asignado (o pasar NULL) deshace la reasignación (entrenador_real_id =
-- NULL). Solo se audita si cambia el responsable efectivo.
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

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_del_equipo) then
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

ALTER FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") OWNER TO "postgres";


-- Balones disponibles en todo un pabellón (suma de sus canchas) — valor
-- inicial de "Balones entregados" de un partido local, que se juega a
-- cancha completa (feature #587).
CREATE OR REPLACE FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(sum(balones_disponibles_cancha(c.id, p_tipo_balon)), 0)::integer
  from canchas c
  where c.pabellon_id = p_pabellon_id;
$$;

ALTER FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") OWNER TO "postgres";


-- Quien lleva un partido reasignado también puede reportar incidencias sobre él.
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

  return true;
end;
$$;


-- Estadísticas: las reasignaciones de partidos cuentan para el entrenador
-- asignado, igual que las de sesiones (entrenador_real_id distinto del
-- asignado).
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


-- Policies (decorativas para la app, que va por pg directo — techdebt #171 —
-- pero se mantienen coherentes): quien lleva un partido reasignado lo ve y
-- lo actualiza, igual que en sesiones.
DROP POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos";
CREATE POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos" FOR SELECT USING ((("entrenador_id" = "public"."app_current_user_id"()) OR ("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

DROP POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos";
CREATE POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos" FOR UPDATE USING ((("entrenador_id" = "public"."app_current_user_id"()) OR ("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));


-- Funciones internas: sin EXECUTE para PUBLIC/anon/authenticated (Supabase
-- concede EXECUTE a anon/authenticated por defecto y REVOKE ... FROM PUBLIC
-- no lo retira — ver migración 1790271451305).
REVOKE ALL ON FUNCTION "public"."asignar_entrenador_principal_partido"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."asignar_entrenador_principal_partido"() FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."asignar_entrenador_principal_partido"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text") TO "service_role";


-- Datos: partidos existentes sin entrenador → principal de su equipo
-- (dispara el trigger de solapes para cada uno). Después, un recálculo
-- inicial para los responsables que ya tenían partidos asignados antes de
-- esta migración, que no pasan por ningún UPDATE.
UPDATE "public"."partidos" p
   SET entrenador_id = eq.entrenador_principal_id
  FROM "public"."eventos" e
  JOIN "public"."equipos" eq ON eq.id = e.equipo_id
 WHERE e.id = p.evento_id
   AND p.entrenador_id IS NULL
   AND eq.entrenador_principal_id IS NOT NULL;

SELECT "public"."recalcular_conflictos_partidos_entrenador"(r.responsable)
  FROM (SELECT DISTINCT coalesce(entrenador_real_id, entrenador_id) AS responsable FROM "public"."partidos") r
 WHERE r.responsable IS NOT NULL;

-- Down Migration

-- Las incidencias de conflicto creadas por esta migración o por los
-- triggers se quedan (son operaciones reales); los entrenadores rellenados
-- en partidos antiguos también (no se puede distinguir cuáles eran NULL).

DROP POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos";
CREATE POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos" FOR UPDATE USING ((("entrenador_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

DROP POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos";
CREATE POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos" FOR SELECT USING ((("entrenador_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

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
    select e.equipo_id, p.entrenador_id
      into v_equipo_id, v_entrenador_partido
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

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$$;

DROP FUNCTION "public"."balones_disponibles_pabellon"("p_pabellon_id" "uuid", "p_tipo_balon" "text");
DROP FUNCTION "public"."reasignar_partido"("p_partido_id" "uuid", "p_nuevo_entrenador_id" "uuid");

DROP TRIGGER "al_cambiar_principal_equipo_actualizar_partidos" ON "public"."equipos";
DROP FUNCTION "public"."al_cambiar_principal_equipo_actualizar_partidos"();

DROP TRIGGER "al_mover_evento_partido_recalcular_conflictos" ON "public"."eventos";
DROP FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"();

DROP TRIGGER "al_cambiar_partido_recalcular_conflictos" ON "public"."partidos";
DROP FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();

DROP FUNCTION "public"."recalcular_conflictos_partidos_entrenador"("p_entrenador_id" "uuid");
DROP FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid");
DROP FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid");

DROP TRIGGER "al_crear_partido_asignar_principal" ON "public"."partidos";
DROP FUNCTION "public"."asignar_entrenador_principal_partido"();

-- Las filas de historial de partidos no caben en el modelo anterior.
DELETE FROM "public"."historial_reasignaciones" WHERE "partido_id" IS NOT NULL;
ALTER TABLE "public"."historial_reasignaciones" DROP CONSTRAINT "historial_reasignaciones_max_un_origen";
ALTER TABLE "public"."historial_reasignaciones" DROP CONSTRAINT "historial_reasignaciones_partido_id_fkey";
ALTER TABLE "public"."historial_reasignaciones" DROP COLUMN "partido_id";

ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_entrenador_real_id_fkey";
ALTER TABLE "public"."partidos" DROP COLUMN "entrenador_real_id";
