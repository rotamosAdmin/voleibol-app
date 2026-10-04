-- Up Migration

-- Feature #603 (épica #572 · Compliance RGPD): acceso del rol
-- `director_tecnico` a lo deportivo de Administración (permiso
-- `gestionarDeportivo` de lib/auth/permisos.ts).
--
-- 1. puede_gestionar_deportivo(): admin o director técnico. Mismo patrón que
--    es_admin()/puede_gestionar_personas() (feature #581).
-- 2. Las funciones SECURITY DEFINER que usan las pantallas deportivas
--    (temporadas, horarios, cuadrante, reasignaciones, estadísticas)
--    cambian es_admin() por puede_gestionar_deportivo(). Cuerpos copiados
--    literalmente de docs/schema.sql, sin ningún otro cambio (los mensajes
--    "Solo un administrador..." se conservan: los leen los tests y la UI).
--    No se tocan equipos_sesiones_afectados_por_cierre() (cierre de
--    pabellones: el director técnico solo los consulta), suprimir_persona()
--    ni puede_reportar_incidencia().
-- 3. persona_roles: la secretaría tampoco da ni quita el rol de director
--    técnico (ROLES_DE_ADMINISTRACION en código).

CREATE FUNCTION "public"."puede_gestionar_deportivo"() RETURNS boolean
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

-- Supabase concede EXECUTE a anon/authenticated por defecto: REVOKE explícito.
REVOKE ALL ON FUNCTION "public"."puede_gestionar_deportivo"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."puede_gestionar_deportivo"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."puede_gestionar_deportivo"() FROM "authenticated";
GRANT EXECUTE ON FUNCTION "public"."puede_gestionar_deportivo"() TO "service_role";
GRANT EXECUTE ON FUNCTION "public"."puede_gestionar_deportivo"() TO "app_voleibol";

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

DROP POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles;

CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico'])))))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria', 'director_tecnico'])))));

-- Down Migration

DROP POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles;

CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria'])))))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria'])))));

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

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false)) then
    raise exception 'No tienes permiso sobre esta sesión';
  end if;

  perform set_config('app.origen_cambio', 'automatico', true);

  update sesiones
     set balones_recibidos = p_valor
   where id = p_sesion_id;
end;
$$;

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
  if not es_admin() then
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

CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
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

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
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

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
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
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone 'Europe/Madrid';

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

DROP FUNCTION "public"."puede_gestionar_deportivo"();
