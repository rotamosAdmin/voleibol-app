-- Up Migration

-- Feature #604 (épica #572 · Compliance RGPD): acceso del rol
-- `responsable_material` (balones, estadísticas e incidencias de material).
--
-- 1. puede_ver_estadisticas(): admin, director técnico o responsable de
--    material (permiso `verEstadisticas` de lib/auth/permisos.ts). Mismo
--    patrón que puede_gestionar_deportivo() (feature #603).
-- 2. estadisticas_entrenadores() cambia puede_gestionar_deportivo() por
--    puede_ver_estadisticas(). Cuerpo copiado literalmente de
--    docs/schema.sql, sin ningún otro cambio (el mensaje "Solo un
--    administrador..." se conserva: lo leen los tests y la UI).
-- 3. persona_roles: la secretaría tampoco da ni quita el rol de
--    responsable de material (ROLES_DE_ADMINISTRACION en código).
--
-- Operaciones y canchas no necesitan cambios: para app_voleibol su
-- barrera es el código (lib/operaciones/visibilidad.ts, gestionarBalones).

CREATE FUNCTION "public"."puede_ver_estadisticas"() RETURNS boolean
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

-- Supabase concede EXECUTE a anon/authenticated por defecto: REVOKE explícito.
REVOKE ALL ON FUNCTION "public"."puede_ver_estadisticas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."puede_ver_estadisticas"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."puede_ver_estadisticas"() FROM "authenticated";
GRANT EXECUTE ON FUNCTION "public"."puede_ver_estadisticas"() TO "service_role";
GRANT EXECUTE ON FUNCTION "public"."puede_ver_estadisticas"() TO "app_voleibol";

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

DROP POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles;

CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico', 'responsable_material'])))))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico', 'responsable_material'])))));

-- Down Migration

DROP POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles;

CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico'])))))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico'])))));

CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not puede_gestionar_deportivo() then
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

DROP FUNCTION "public"."puede_ver_estadisticas"();
