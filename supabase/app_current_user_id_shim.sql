-- ============================================================
-- Techdebt #150 (sub-issue 119.2 de la épica #33/#119): función
-- app_current_user_id() (shim) y sustitución de auth.uid()/auth.role() en
-- RLS y funciones
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama techdebt/150-app-current-user-id).
--
-- Problema:
--   13 funciones SECURITY DEFINER + policies llaman a auth.uid() y 6
--   policies más usan auth.role() = 'authenticated' — ambas son funciones
--   nativas de PostgREST/Supabase Auth, que solo tienen sentido dentro de
--   ese contexto. Sustituirlas de golpe sin red de seguridad rompería
--   cualquier llamador que todavía no esté migrado al driver Postgres
--   directo (lib/db/pool.ts, techdebt #149; sub-issues 119.3-119.8) en el
--   mismo instante del despliegue.
--
-- Qué hace:
--   - Nueva función app_current_user_id(): mientras nada fije
--     app.current_user_id (ningún llamador migrado todavía), se comporta
--     exactamente como auth.uid() hoy — shim no-op por construcción.
--   - Sustituye mecánicamente cada auth.uid() por app_current_user_id() en
--     las 13 funciones/policies, y cada auth.role() = 'authenticated' por
--     app_current_user_id() IS NOT NULL en las 6 policies adicionales —
--     sin tocar ninguna otra parte de la lógica de negocio (mismos
--     coalesce(...) que ya corrigió el bug #105, preservados tal cual).
--   - Confirmado que el equivalente de auth.role() no cambia el
--     comportamiento entre anon y authenticated: un anon no tiene JWT
--     (auth.uid() ya es NULL hoy) ni fija app.current_user_id, así que
--     app_current_user_id() IS NOT NULL da el mismo resultado (false) que
--     auth.role() = 'authenticated' da hoy para ese rol.
--
-- Funciones tocadas (13): actualizar_balones_automatico,
-- cancelar_entrenamiento, cancelar_ocurrencia_horario,
-- comprobar_conflicto_al_generar_sesion, crear_entrenamiento_puntual,
-- deshacer_cancelacion_entrenamiento, deshacer_cancelacion_ocurrencia,
-- es_admin, puede_reportar_incidencia, reasignar_sesion,
-- registrar_cambio_balones, registrar_resolucion_incidencia (12 con
-- auth.uid() en su cuerpo ejecutable) + la política de incidencias, que
-- además de auth.uid() usa auth.role().
--
-- Policies tocadas (14 CREATE POLICY distintas, cubren los 9 + 6 - 1
-- solapada del recuento del issue):
--   - Admin inserta cualquier sesión, entrenador solo las suyas (sesiones)
--   - Cualquier autenticado puede reportar una incidencia (incidencias)
--   - Entrenador actualiza su partido o admin todos (partidos)
--   - Entrenador ve sus partidos o admin ve todos (partidos)
--   - Entrenador ve sus sesiones o admin ve todas (sesiones)
--   - Lectura para autenticados (canchas, equipos,
--     horarios_ocurrencias_canceladas, horarios_recurrentes, pabellones)
--   - Segundo entrenador ve las sesiones de su equipo (sesiones)
--   - Solo quien lleva la sesión ahora mismo puede editarla (sesiones)
--   - Ver el propio perfil o todos si admin (perfiles)
--   - Ver incidencias propias o todas si admin (incidencias)
--
-- Regresión (tests/rpc/, ver docs/DATABASE.md "Antes de desplegar un
-- cambio de esquema"): todos los tests ya existentes de tests/rpc/ deben
-- seguir en verde SIN MODIFICARLOS — es la prueba de que el shim es un
-- no-op. Añadidos antes de este script (huecos de cobertura detectados en
-- la auditoría de la techdebt #150): tests/rpc/esAdmin.test.ts,
-- tests/rpc/registrarCambioBalones.test.ts,
-- tests/rpc/registrarResolucionIncidencia.test.ts,
-- tests/rpc/comprobarConflictoAlGenerarSesion.test.ts,
-- tests/rpc/politicasLecturaAutenticados.test.ts.
--
-- Rollback: no hace falta un script de rollback aparte — basta con
-- reejecutar la versión anterior de cada función/policy (auth.uid() /
-- auth.role() = 'authenticated' en vez de app_current_user_id()), tal
-- como quedaban documentadas en docs/schema.sql antes de esta rama; la
-- función app_current_user_id() puede quedarse sin uso si se revierte.
--
-- Seguro de re-ejecutar: CREATE OR REPLACE FUNCTION es idempotente;
-- DROP POLICY IF EXISTS + CREATE POLICY también. Envuelto en una
-- transacción — si alguna sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."app_current_user_id"() returns "uuid"
    language "sql" stable
    as $$
  select coalesce(nullif(current_setting('app.current_user_id', true), '')::uuid, auth.uid())
$$;

alter function "public"."app_current_user_id"() owner to "postgres";

grant all on function "public"."app_current_user_id"() to "anon";
grant all on function "public"."app_current_user_id"() to "authenticated";
grant all on function "public"."app_current_user_id"() to "service_role";

-- --- Funciones -----------------------------------------------------------

create or replace function "public"."actualizar_balones_automatico"("p_sesion_id" uuid, "p_valor" integer) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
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

alter function "public"."actualizar_balones_automatico"("p_sesion_id" uuid, "p_valor" integer) owner to "postgres";

grant all on function "public"."actualizar_balones_automatico"("p_sesion_id" uuid, "p_valor" integer) to "anon";
grant all on function "public"."actualizar_balones_automatico"("p_sesion_id" uuid, "p_valor" integer) to "authenticated";
grant all on function "public"."actualizar_balones_automatico"("p_sesion_id" uuid, "p_valor" integer) to "service_role";

create or replace function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) returns table("incidencia_id" uuid)
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
    from sesiones
   where id = p_sesion_id;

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
     set estado = 'cancelada',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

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
  -- activa, ni un horario recurrente vigente sin materializar) y se
  -- resuelve.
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

alter function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) owner to "postgres";

grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "anon";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "authenticated";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "service_role";

create or replace function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Además de admin y principal/secundario del equipo, puede cancelar quien
  -- lleve esta ocurrencia por asignación aunque sea un tercero
  -- ("Entrenador temporal", lib/rolEntrenador.ts) — bug #80: ya podía
  -- cancelar la misma sesión una vez materializada
  -- (cancelar_entrenamiento() ya incluye entrenador_real_id/
  -- entrenador_asignado_id), pero no una ocurrencia futura sin sesión aún.
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Si ya se materializó una sesión de este horario para esta fecha (p. ej.
  -- es hoy y el entrenador ya entró a /entrenador), no se cancela por aquí
  -- — esta función es solo para ocurrencias futuras sin sesión generada.
  select exists (
    select 1 from sesiones
    where horario_recurrente_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_recurrente_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_recurrente_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$$;

alter function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

create or replace function "public"."comprobar_conflicto_al_generar_sesion"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Una sesión que nace ya cancelada (ocurrencia de hoy que tenía un
  -- override en horarios_ocurrencias_canceladas) no puede "colisionar" con
  -- nada: no tiene sentido avisar de un conflicto contra un entrenamiento
  -- que no va a darse.
  if new.estado = 'cancelada' then
    return new;
  end if;

  -- Se dispara solo al generarse una sesión recurrente (ver WHEN del
  -- trigger). Cubre el caso inverso al de crear_entrenamiento_puntual():
  -- un entrenamiento puntual creado ANTES de que este horario recurrente
  -- se materializara (se generan de forma perezosa, al entrar el
  -- entrenador habitual a su cuadrante), que en su momento no pudo
  -- detectar el conflicto porque esta sesión todavía no existía.
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento recurrente se ha detectado que coincide con otro ya planificado en la misma cancha.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

alter function "public"."comprobar_conflicto_al_generar_sesion"() owner to "postgres";

grant all on function "public"."comprobar_conflicto_al_generar_sesion"() to "anon";
grant all on function "public"."comprobar_conflicto_al_generar_sesion"() to "authenticated";
grant all on function "public"."comprobar_conflicto_al_generar_sesion"() to "service_role";

create or replace function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer default 90, "p_tipo_balon" text default 'v4000'::text) returns "uuid"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into sesiones (
    horario_recurrente_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    app_current_user_id(), app_current_user_id(),
    p_fecha_hora, p_duracion_minutos, p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (recurrentes ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.id;
  end loop;

  -- Conflicto con horarios recurrentes vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_recurrentes h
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
        where s2.horario_recurrente_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_recurrente_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nueva_sesion_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario y cancha con otro ya planificado.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

alter function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" text) owner to "postgres";

grant all on function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" text) to "anon";
grant all on function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" text) to "authenticated";
grant all on function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" text) to "service_role";

create or replace function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
    from sesiones
   where id = p_sesion_id;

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
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

alter function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "service_role";

create or replace function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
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
    from horarios_recurrentes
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
   where horario_recurrente_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

alter function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

create or replace function "public"."es_admin"() returns boolean
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select exists (
    select 1 from perfiles
    where id = app_current_user_id() and rol = 'admin'
  );
$$;

alter function "public"."es_admin"() owner to "postgres";

grant all on function "public"."es_admin"() to "anon";
grant all on function "public"."es_admin"() to "authenticated";
grant all on function "public"."es_admin"() to "service_role";

create or replace function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) returns boolean
    language "plpgsql" stable security definer
    set "search_path" to 'public'
    as $$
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

  -- Incidencia asociada a una sesión: mismo criterio de pertenencia que ya
  -- usan cancelar_entrenamiento() y funciones similares (asignado, real, o
  -- entrenador principal/secundario del equipo de la sesión).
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

  -- Incidencia asociada a un partido: mismo criterio, sobre
  -- partidos.entrenador_id y el equipo del propio partido.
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

  -- Incidencia general (pabellón/cancha, sin sesión ni partido): no tiene
  -- un "propietario" natural que restringir — cualquier autenticado puede
  -- reportarla (ver issue #48).
  return true;
end;
$$;

alter function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) owner to "postgres";

grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "anon";
grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "authenticated";
grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "service_role";

create or replace function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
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

  -- Una sesión cancelada no se reasigna: "tomar el hueco" es siempre crear
  -- un entrenamiento puntual nuevo, nunca reasignar la sesión cancelada
  -- (ver issue #4). Antes de esto, la función lo permitía en silencio sin
  -- cambiar el estado.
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

alter function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) owner to "postgres";

grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "anon";
grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "authenticated";
grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "service_role";

create or replace function "public"."registrar_cambio_balones"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_origen text := coalesce(current_setting('app.origen_cambio', true), 'manual');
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

alter function "public"."registrar_cambio_balones"() owner to "postgres";

grant all on function "public"."registrar_cambio_balones"() to "anon";
grant all on function "public"."registrar_cambio_balones"() to "authenticated";
grant all on function "public"."registrar_cambio_balones"() to "service_role";

create or replace function "public"."registrar_resolucion_incidencia"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_origen text := coalesce(current_setting('app.origen_incidencia', true), 'manual');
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

alter function "public"."registrar_resolucion_incidencia"() owner to "postgres";

grant all on function "public"."registrar_resolucion_incidencia"() to "anon";
grant all on function "public"."registrar_resolucion_incidencia"() to "authenticated";
grant all on function "public"."registrar_resolucion_incidencia"() to "service_role";

-- --- Policies --------------------------------------------------------------

drop policy if exists "Admin inserta cualquier sesión, entrenador solo las suyas" on "public"."sesiones";
create policy "Admin inserta cualquier sesión, entrenador solo las suyas" on "public"."sesiones"
  for insert with check (
    es_admin() or entrenador_asignado_id = app_current_user_id()
  );

drop policy if exists "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias";
create policy "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias"
  for insert with check (
    app_current_user_id() is not null
    and reportado_por = app_current_user_id()
    and puede_reportar_incidencia(sesion_id, partido_id)
  );

drop policy if exists "Entrenador actualiza su partido o admin todos" on "public"."partidos";
create policy "Entrenador actualiza su partido o admin todos" on "public"."partidos"
  for update using (
    entrenador_id = app_current_user_id() or es_admin()
  );

drop policy if exists "Entrenador ve sus partidos o admin ve todos" on "public"."partidos";
create policy "Entrenador ve sus partidos o admin ve todos" on "public"."partidos"
  for select using (
    entrenador_id = app_current_user_id() or es_admin()
  );

drop policy if exists "Entrenador ve sus sesiones o admin ve todas" on "public"."sesiones";
create policy "Entrenador ve sus sesiones o admin ve todas" on "public"."sesiones"
  for select using (
    entrenador_asignado_id = app_current_user_id() or entrenador_real_id = app_current_user_id() or es_admin()
  );

drop policy if exists "Lectura para autenticados" on "public"."canchas";
create policy "Lectura para autenticados" on "public"."canchas"
  for select using (app_current_user_id() is not null);

drop policy if exists "Lectura para autenticados" on "public"."equipos";
create policy "Lectura para autenticados" on "public"."equipos"
  for select using (app_current_user_id() is not null);

drop policy if exists "Lectura para autenticados" on "public"."horarios_ocurrencias_canceladas";
create policy "Lectura para autenticados" on "public"."horarios_ocurrencias_canceladas"
  for select using (app_current_user_id() is not null);

drop policy if exists "Lectura para autenticados" on "public"."horarios_recurrentes";
create policy "Lectura para autenticados" on "public"."horarios_recurrentes"
  for select using (app_current_user_id() is not null);

drop policy if exists "Lectura para autenticados" on "public"."pabellones";
create policy "Lectura para autenticados" on "public"."pabellones"
  for select using (app_current_user_id() is not null);

drop policy if exists "Segundo entrenador ve las sesiones de su equipo" on "public"."sesiones";
create policy "Segundo entrenador ve las sesiones de su equipo" on "public"."sesiones"
  for select using (
    exists (
      select 1 from equipos eq
      where eq.id = sesiones.equipo_id
        and eq.entrenador_secundario_id = app_current_user_id()
    )
  );

drop policy if exists "Solo quien lleva la sesión ahora mismo puede editarla" on "public"."sesiones";
create policy "Solo quien lleva la sesión ahora mismo puede editarla" on "public"."sesiones"
  for update using (
    entrenador_real_id = app_current_user_id() or es_admin()
  ) with check (
    entrenador_real_id = app_current_user_id() or es_admin()
  );

drop policy if exists "Ver el propio perfil o todos si admin" on "public"."perfiles";
create policy "Ver el propio perfil o todos si admin" on "public"."perfiles"
  for select using (
    id = app_current_user_id() or es_admin()
  );

drop policy if exists "Ver incidencias propias o todas si admin" on "public"."incidencias";
create policy "Ver incidencias propias o todas si admin" on "public"."incidencias"
  for select using (
    reportado_por = app_current_user_id() or es_admin()
  );

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
