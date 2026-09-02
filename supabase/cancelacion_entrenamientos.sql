-- ============================================================
-- Feature #4: Cancelación de sesiones de entrenamiento (entrenador)
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/4-cancelar-entrenos).
--
-- Qué hace:
--   - Nueva columna sesiones.motivo_cancelacion (motivo elegido de una
--     lista fija, se rellena solo al cancelar).
--   - Nueva tabla horarios_ocurrencias_canceladas: cancela una ocurrencia
--     FUTURA de un horario planificado (aún sin sesión generada) sin crear
--     ninguna fila de sesiones — mientras exista, esa fecha se ignora en la
--     detección de conflictos y no cuenta como hueco ocupado.
--   - Nueva tabla historial_cancelaciones: auditoría append-only de cada
--     cancelación/deshecho (sesión ya materializada, u ocurrencia futura),
--     con motivo, quién y cuándo — mismo patrón que historial_reasignaciones
--     (tabla de eventos independiente, no se infiere del estado actual).
--   - cancelar_entrenamiento(p_sesion_id, p_motivo): sustituye a la versión
--     de un solo parámetro. Amplía el permiso a entrenador principal o
--     secundario del equipo (antes solo entrenador_real_id), exige motivo,
--     rechaza cancelar una sesión 'finalizada', y registra el evento en
--     historial_cancelaciones. Conserva la resolución de conflictos ya
--     existente.
--   - deshacer_cancelacion_entrenamiento(p_sesion_id) (nueva): revierte una
--     sesión cancelada a 'pendiente', solo si nadie ha ocupado ya el hueco
--     (sesion_sigue_en_conflicto devuelve false).
--   - cancelar_ocurrencia_horario(p_horario_id, p_fecha, p_motivo) /
--     deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha) (nuevas):
--     cancelar/deshacer una ocurrencia futura de un horario planificado que
--     todavía no tiene sesión generada, vía horarios_ocurrencias_canceladas.
--   - reasignar_sesion(): ahora rechaza explícitamente reasignar una sesión
--     'cancelada' (antes lo permitía sin avisar, sin cambiar el estado) —
--     "tomar el hueco" pasa a ser siempre crear un entrenamiento puntual
--     nuevo, nunca reasignar la sesión cancelada.
--   - comprobar_conflicto_horario() / crear_entrenamiento_puntual() /
--     comprobar_conflicto_al_generar_sesion(): excluyen del cálculo de
--     conflicto las ocurrencias con override en
--     horarios_ocurrencias_canceladas, y no generan incidencia de conflicto
--     al materializar una sesión que nace ya cancelada.
--   - cuadrante_entrenamientos_puntuales(): añade estado,
--     equipo_entrenador_principal_id y equipo_entrenador_secundario_id a la
--     salida, necesarios para mostrar el botón "Cancelar" en el cuadrante
--     del entrenador solo a quien corresponda.
--
-- Seguro de re-ejecutar: columnas y tablas con IF NOT EXISTS, funciones con
-- DROP FUNCTION explícito donde cambia la firma o el tipo de retorno (mismo
-- patrón que usa el proyecto desde la Fase 8, ver docs/PROJECT_HISTORY.md) y
-- CREATE OR REPLACE en el resto. Envuelto en una transacción — si cualquier
-- sentencia falla, no se aplica nada.
-- ============================================================

begin;

-- --- Columna nueva en sesiones -------------------------------------------

alter table "public"."sesiones"
  add column if not exists "motivo_cancelacion" text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sesiones_motivo_cancelacion_check'
  ) then
    alter table "public"."sesiones"
      add constraint "sesiones_motivo_cancelacion_check"
      check (motivo_cancelacion is null or motivo_cancelacion = any (array[
        'ausencia_entrenador', 'faltan_jugadores', 'problema_pabellon',
        'climatologia_adversa', 'material_insuficiente', 'otros'
      ]));
  end if;
end $$;

-- --- Tablas nuevas ---------------------------------------------------------

create table if not exists "public"."horarios_ocurrencias_canceladas" (
  "horario_recurrente_id" uuid not null references "public"."horarios_recurrentes"("id") on delete cascade,
  "fecha" date not null,
  "motivo" text not null check (motivo = any (array[
    'ausencia_entrenador', 'faltan_jugadores', 'problema_pabellon',
    'climatologia_adversa', 'material_insuficiente', 'otros'
  ])),
  "cancelado_por" uuid references "public"."perfiles"("id") on delete set null,
  "fecha_hora" timestamp with time zone not null default now(),
  primary key ("horario_recurrente_id", "fecha")
);

alter table "public"."horarios_ocurrencias_canceladas" owner to "postgres";
alter table "public"."horarios_ocurrencias_canceladas" enable row level security;

create table if not exists "public"."historial_cancelaciones" (
  "id" uuid default gen_random_uuid() not null primary key,
  "sesion_id" uuid references "public"."sesiones"("id") on delete cascade,
  "horario_recurrente_id" uuid references "public"."horarios_recurrentes"("id") on delete set null,
  "fecha_ocurrencia" date,
  "equipo_id" uuid references "public"."equipos"("id") on delete set null,
  "cancha_id" uuid references "public"."canchas"("id") on delete set null,
  "accion" text not null check (accion = any (array['cancelada', 'deshecha'])),
  "motivo" text,
  "actor_id" uuid references "public"."perfiles"("id") on delete set null,
  "fecha_hora" timestamp with time zone not null default now()
);

alter table "public"."historial_cancelaciones" owner to "postgres";
alter table "public"."historial_cancelaciones" enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'horarios_ocurrencias_canceladas'
      and policyname = 'Lectura para autenticados'
  ) then
    create policy "Lectura para autenticados" on "public"."horarios_ocurrencias_canceladas"
      for select using (auth.role() = 'authenticated');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'historial_cancelaciones'
      and policyname = 'Solo admin ve el historial de cancelaciones'
  ) then
    create policy "Solo admin ve el historial de cancelaciones" on "public"."historial_cancelaciones"
      for select using (es_admin());
  end if;
end $$;

grant all on table "public"."horarios_ocurrencias_canceladas" to "anon";
grant all on table "public"."horarios_ocurrencias_canceladas" to "authenticated";
grant all on table "public"."horarios_ocurrencias_canceladas" to "service_role";

grant all on table "public"."historial_cancelaciones" to "anon";
grant all on table "public"."historial_cancelaciones" to "authenticated";
grant all on table "public"."historial_cancelaciones" to "service_role";

-- --- cancelar_entrenamiento: sustituye a la versión de un solo parámetro --

drop function if exists "public"."cancelar_entrenamiento"("p_sesion_id" uuid);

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

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_entrenador_real = auth.uid() or v_entrenador_asignado = auth.uid() or v_puede_cancelar) then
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
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, auth.uid());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias) — ver
  -- registrar_resolucion_incidencia().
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

alter function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) owner to "postgres";

grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "anon";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "authenticated";
grant all on function "public"."cancelar_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "service_role";

-- --- deshacer_cancelacion_entrenamiento (nueva) ---------------------------

create or replace function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid) returns "void"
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_entrenador_real = auth.uid() or v_entrenador_asignado = auth.uid() or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid) to "anon";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid) to "authenticated";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid) to "service_role";

-- --- cancelar_ocurrencia_horario / deshacer_cancelacion_ocurrencia (nuevas) --

create or replace function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id into v_equipo_id, v_cancha_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  select exists (
    select 1 from sesiones
    where horario_recurrente_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_recurrente_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, auth.uid())
  on conflict (horario_recurrente_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, auth.uid());
end;
$$;

alter function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."cancelar_ocurrencia_horario"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

create or replace function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
begin
  select equipo_id, cancha_id into v_equipo_id, v_cancha_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_recurrente_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date) to "anon";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date) to "authenticated";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date) to "service_role";

-- --- reasignar_sesion: bloquea reasignar una sesión cancelada ------------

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

  if v_estado = 'cancelada' then
    raise exception 'No se puede reasignar un entrenamiento cancelado';
  end if;

  select exists (
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = auth.uid()
  ) into v_es_segundo;

  if not (es_admin() or v_asignado = auth.uid() or v_real = auth.uid() or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  update sesiones
     set entrenador_real_id = p_nuevo_entrenador_id,
         estado = case when v_estado = 'finalizada' then v_estado else 'pendiente' end,
         balones_recibidos_confirmado = case when v_estado = 'finalizada' then balones_recibidos_confirmado else false end
   where id = p_sesion_id;

  if v_real is distinct from p_nuevo_entrenador_id then
    insert into historial_reasignaciones (sesion_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_sesion_id, v_equipo_id, v_real, p_nuevo_entrenador_id, auth.uid());
  end if;
end;
$$;

alter function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) owner to "postgres";

grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "anon";
grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "authenticated";
grant all on function "public"."reasignar_sesion"("p_sesion_id" uuid, "p_nuevo_entrenador_id" uuid) to "service_role";

-- --- comprobar_conflicto_horario: excluye ocurrencias con override -------

create or replace function "public"."comprobar_conflicto_horario"("p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer default 90) returns table("sesion_id" uuid, "equipo_nombre" text, "hora_texto" text)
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
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_recurrente_id = h.id
        and hoc.fecha = par.fecha_local
    );
$$;

alter function "public"."comprobar_conflicto_horario"("p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer) owner to "postgres";

-- --- crear_entrenamiento_puntual: excluye ocurrencias con override -------

create or replace function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer default 90, "p_tipo_balon" text default 'v4000'::text) returns uuid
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
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_recurrente_id = h.id
          and hoc.fecha = v_fecha_local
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

alter function "public"."crear_entrenamiento_puntual"("p_equipo_id" uuid, "p_cancha_id" uuid, "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" text) owner to "postgres";

-- --- comprobar_conflicto_al_generar_sesion: no marca conflicto si nace ya cancelada --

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

-- --- cuadrante_entrenamientos_puntuales: añade estado y entrenadores del equipo --

drop function if exists "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date);

create or replace function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) returns table(
    "id" uuid, "fecha_hora" timestamp with time zone, "estado" text,
    "equipo_nombre" text, "equipo_tipo_liga" text, "equipo_categoria" text,
    "equipo_entrenador_principal_id" uuid, "equipo_entrenador_secundario_id" uuid,
    "entrenador_principal_nombre" text,
    "pabellon_id" uuid, "pabellon_nombre" text, "cancha_id" uuid, "cancha_nombre" text
  )
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select
    s.id,
    s.fecha_hora,
    s.estado,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    p.id,
    p.nombre,
    c.id,
    c.nombre
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join perfiles ep on ep.id = eq.entrenador_principal_id
  where s.horario_recurrente_id is null
    and s.estado <> 'cancelada'
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$$;

alter function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) owner to "postgres";

grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "anon";
grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "authenticated";
grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "service_role";

commit;
