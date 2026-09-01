-- ============================================================
-- Bug #2: Sesiones puntuales superpuestas
-- ============================================================
-- Aplica sobre la base de datos de Supabase el fix ya reflejado en
-- docs/schema.sql (rama bugfix/2-sesiones-superpuestas).
--
-- Qué hace:
--   1. comprobar_conflicto_horario(): ahora también consulta
--      horarios_recurrentes, no solo "sesiones" ya materializadas.
--   2. crear_entrenamiento_puntual(): mismo chequeo ampliado, y además
--      marca conflicto_aviso en la propia sesión recién creada (antes solo
--      se marcaba la sesión preexistente).
--   3. Trigger nuevo al_generar_sesion_recurrente_comprobar_conflicto:
--      cubre el caso simétrico, cuando una sesión recurrente se
--      materializa DESPUÉS de que ya exista un puntual solapado. La
--      incidencia que crea queda con reportado_por = auth.uid() para que
--      el propio entrenador (vía lib/generarSesiones.ts) pueda leerla de
--      vuelta y disparar el email de aviso al admin.
--   4. RPC nueva cancelar_entrenamiento(): sustituye al UPDATE directo que
--      hacía PantallaSesion.tsx. Al cancelar una sesión, resuelve su propia
--      incidencia de conflicto (si la tenía) y la de cualquier otra sesión
--      de la misma cancha que ya no tenga con qué solaparse — comprobando
--      tanto otras sesiones activas COMO horarios_recurrentes vigentes sin
--      materializar ese día — devolviendo qué incidencias quedaron
--      resueltas para que el cliente dispare el email de "conflicto
--      resuelto".
--   5. Bug adicional corregido de camino: el chequeo de "¿este horario
--      recurrente ya tiene sesión generada para este día?" (usado en
--      comprobar_conflicto_horario, crear_entrenamiento_puntual y ahora
--      cancelar_entrenamiento) no filtraba las sesiones CANCELADAS — una
--      ocurrencia cancelada de un horario recurrente "tapaba" ese horario
--      frente al chequeo de conflicto, dejando pasar solapamientos reales
--      sin detectar. Ahora se excluyen las canceladas de esa comprobación.
--   6. Función helper nueva sesion_sigue_en_conflicto() y RPC nueva
--      borrar_horario_recurrente(): cierra el último hueco — si se borra
--      el horario recurrente (no la sesión) contra el que colisionaba una
--      sesión, esa sesión también se resuelve (mismo email de "conflicto
--      resuelto"). cancelar_entrenamiento() se ha simplificado para
--      reutilizar el mismo helper en vez de repetir la comprobación.
--   7. Bug de zona horaria: el texto de hora que se muestra al detectar un
--      conflicto (tanto en el aviso del confirm() del cliente como en el
--      conflicto_aviso guardado) usaba to_char(timestamptz, 'HH24:MI') sin
--      convertir a Europe/Madrid — Postgres formatea con el huso horario
--      de la sesión (UTC en Supabase), así que con el horario de verano
--      activo (UTC+2) una sesión de las 20:40 se mostraba como "18:40".
--      Corregido en comprobar_conflicto_horario() y
--      crear_entrenamiento_puntual() con "at time zone 'Europe/Madrid'"
--      antes de formatear.
--
-- El aviso sigue siendo blando: nunca bloquea la creación.
--
-- v5: si ya ejecutaste una versión anterior (sin borrar_horario_recurrente,
-- sin sesion_sigue_en_conflicto, o con el bug de zona horaria del punto 7),
-- vuelve a ejecutar este — es un CREATE OR REPLACE, seguro de repetir.
--
-- Seguro de re-ejecutar: todo son CREATE OR REPLACE. Envuelto en una
-- transacción — si cualquier sentencia falla, no se aplica nada.
--
-- Rollback: fix_sesiones_puntuales_superpuestas_rollback.sql (en esta
-- misma carpeta) deja las funciones exactamente como estaban antes.
-- ============================================================

begin;

-- 0a) Función helper: ¿esta sesión sigue teniendo con qué solaparse ahora
--     mismo? Comprueba tanto otras sesiones activas como horarios
--     recurrentes vigentes sin materializar. La usan tanto
--     cancelar_entrenamiento() como borrar_horario_recurrente() para saber
--     si un aviso de conflicto ya se puede resolver.
create or replace function "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") returns boolean
    language "plpgsql" stable security definer
    set "search_path" to 'public'
    as $$
declare
  v_sesion record;
  v_fecha_local date;
  v_dia_semana_local integer;
begin
  select cancha_id, fecha_hora, duracion_minutos, horario_recurrente_id
    into v_sesion
    from sesiones
   where id = p_sesion_id;

  if not found then
    return false;
  end if;

  v_fecha_local := (v_sesion.fecha_hora at time zone 'Europe/Madrid')::date;
  v_dia_semana_local := extract(dow from (v_sesion.fecha_hora at time zone 'Europe/Madrid'))::int;

  return exists (
    select 1
    from sesiones s2
    where s2.cancha_id = v_sesion.cancha_id
      and s2.id <> p_sesion_id
      and s2.estado <> 'cancelada'
      and s2.fecha_hora < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora < s2.fecha_hora + make_interval(mins => coalesce(s2.duracion_minutos, 90))
  ) or exists (
    select 1
    from horarios_recurrentes h
    where h.cancha_id = v_sesion.cancha_id
      and (v_sesion.horario_recurrente_id is null or h.id <> v_sesion.horario_recurrente_id)
      and h.dia_semana = v_dia_semana_local
      and h.vigente_desde <= v_fecha_local
      and (h.vigente_hasta is null or h.vigente_hasta >= v_fecha_local)
      and ((v_fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((v_fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        where s3.horario_recurrente_id = h.id
          and s3.estado <> 'cancelada'
          and (s3.fecha_hora at time zone 'Europe/Madrid')::date = v_fecha_local
      )
  );
end;
$$;

alter function "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") owner to "postgres";

grant all on function "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") to "anon";
grant all on function "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") to "authenticated";
grant all on function "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") to "service_role";


-- 0b) Nueva RPC: borra un horario recurrente y resuelve los conflictos que
--     dejen de tener sentido (cualquier sesión de su misma cancha que ya
--     no tenga con qué solaparse tras la baja de este horario).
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

grant all on function "public"."borrar_horario_recurrente"("p_horario_id" "uuid") to "anon";
grant all on function "public"."borrar_horario_recurrente"("p_horario_id" "uuid") to "authenticated";
grant all on function "public"."borrar_horario_recurrente"("p_horario_id" "uuid") to "service_role";


-- 0c) RPC cancelar_entrenamiento(): simplificada para reutilizar el helper
--     sesion_sigue_en_conflicto() en vez de repetir la comprobación inline.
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

grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" "uuid") to "anon";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" "uuid") to "authenticated";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" "uuid") to "service_role";


-- 1) Nueva función de trigger: comprueba conflictos cuando una sesión
--    recurrente se genera de forma perezosa (asegurarSesionesDeHoy en
--    lib/generarSesiones.ts).
create or replace function "public"."comprobar_conflicto_al_generar_sesion"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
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
      auth.uid(),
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


-- 2) comprobar_conflicto_horario (versión de 3 parámetros, la que usa la
--    app): ahora también consulta horarios_recurrentes.
create or replace function "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer default 90) returns table("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text")
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  with parametros as (
    select
      (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local,
      extract(dow from (p_fecha_hora at time zone 'Europe/Madrid'))::int as dia_semana_local
  )
  select s.id, eq.nombre, to_char(s.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where s.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))

  union all

  -- Horarios recurrentes vigentes ese día que todavía no tienen una sesión
  -- generada para esta fecha (se generan de forma perezosa).
  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5)
  from horarios_recurrentes h
  join equipos eq on eq.id = h.equipo_id
  cross join parametros par
  where h.cancha_id = p_cancha_id
    and h.dia_semana = par.dia_semana_local
    and h.vigente_desde <= par.fecha_local
    and (h.vigente_hasta is null or h.vigente_hasta >= par.fecha_local)
    and ((par.fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((par.fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      where s2.horario_recurrente_id = h.id
        and s2.estado <> 'cancelada'
        and (s2.fecha_hora at time zone 'Europe/Madrid')::date = par.fecha_local
    );
$$;

alter function "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer) owner to "postgres";


-- 3) crear_entrenamiento_puntual (versión de 6 parámetros, la que usa la
--    app): mismo chequeo ampliado a horarios_recurrentes, y ahora se marca
--    conflicto_aviso también en la propia sesión recién creada.
create or replace function "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer default 90, "p_tipo_balon" "text" default 'v4000'::"text") returns "uuid"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
  v_dia_semana_local integer;
begin
  insert into sesiones (
    horario_recurrente_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    auth.uid(), auth.uid(),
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
  -- todavía no se ha generado.
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;
  v_dia_semana_local := extract(dow from (p_fecha_hora at time zone 'Europe/Madrid'))::int;

  if exists (
    select 1
    from horarios_recurrentes h
    where h.cancha_id = p_cancha_id
      and h.dia_semana = v_dia_semana_local
      and h.vigente_desde <= v_fecha_local
      and (h.vigente_hasta is null or h.vigente_hasta >= v_fecha_local)
      and ((v_fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
            < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora
            < ((v_fecha_local + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s2
        where s2.horario_recurrente_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = v_fecha_local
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
      auth.uid(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

alter function "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") owner to "postgres";


-- 4) Trigger nuevo sobre "sesiones".
create or replace trigger "al_generar_sesion_recurrente_comprobar_conflicto"
  after insert on "public"."sesiones"
  for each row
  when (new.horario_recurrente_id is not null)
  execute function "public"."comprobar_conflicto_al_generar_sesion"();

commit;
