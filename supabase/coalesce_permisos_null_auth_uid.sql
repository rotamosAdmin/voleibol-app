-- ============================================================
-- Bug #105: el guard de permisos de varias RPC de sesiones se salta cuando
-- entrenador_real_id/entrenador_asignado_id/entrenador_habitual_id son NULL
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama bugfix/105-guard-permisos-null-auth-uid).
--
-- Motivo del cambio: varias funciones SECURITY DEFINER comprobaban el
-- permiso del usuario con una condición del tipo
--   es_admin() or v_columna = auth.uid() or ... or v_puede_cancelar
-- Cuando v_columna (entrenador_real_id, entrenador_asignado_id,
-- entrenador_habitual_id o partidos.entrenador_id) es NULL — caso habitual
-- de una sesión "pendiente" recién creada, o una ocurrencia sin asignación
-- explícita —, "NULL = auth.uid()" no da false sino NULL (lógica de tres
-- valores de SQL). El OR de varios términos donde alguno es NULL y ninguno
-- es true da NULL, no false; y NOT NULL sigue siendo NULL. PL/pgSQL trata
-- una condición NULL en un IF igual que false: el "raise exception" que
-- bloquea la operación no se ejecutaba, dejando pasar a cualquier usuario
-- autenticado sin relación real con el equipo ni la sesión.
--
-- Qué hace: envuelve cada comparación potencialmente NULL en
-- coalesce(..., false), para que un "no coincide" sea false de verdad y no
-- un desconocido que contamina el OR. No cambia ningún criterio de permiso
-- ya concedido (admin, principal/secundario del equipo, entrenador real o
-- asignado, entrenador habitual, entrenador del partido siguen teniendo
-- exactamente el mismo acceso que antes) — solo corrige el caso en que esas
-- columnas son NULL. Funciones corregidas:
--   - actualizar_balones_automatico(p_sesion_id, p_valor)
--   - cancelar_entrenamiento(p_sesion_id, p_motivo)
--   - cancelar_ocurrencia_horario(p_horario_id, p_fecha, p_motivo)
--   - deshacer_cancelacion_entrenamiento(p_sesion_id, p_motivo)
--   - deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo)
--   - puede_reportar_incidencia(p_sesion_id, p_partido_id)
--   - reasignar_sesion(p_sesion_id, p_nuevo_entrenador_id)
--
-- No cambia ninguna firma ni el tipo de retorno de ninguna función — no
-- hace falta DROP FUNCTION previo, un CREATE OR REPLACE basta. Envuelto en
-- una transacción — si cualquier sentencia falla, no se aplica nada.
-- ============================================================

begin;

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

  if not (es_admin() or coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false)) then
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = auth.uid(), false) or coalesce(v_entrenador_asignado = auth.uid(), false) or v_puede_cancelar) then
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  -- Además de admin y principal/secundario del equipo, puede cancelar quien
  -- lleve esta ocurrencia por asignación aunque sea un tercero
  -- ("Entrenador temporal", lib/rolEntrenador.ts) — bug #80: ya podía
  -- cancelar la misma sesión una vez materializada
  -- (cancelar_entrenamiento() ya incluye entrenador_real_id/
  -- entrenador_asignado_id), pero no una ocurrencia futura sin sesión aún.
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = auth.uid(), false)) then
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = auth.uid(), false) or coalesce(v_entrenador_asignado = auth.uid(), false) or v_puede_cancelar) then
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
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = auth.uid(), false)) then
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
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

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
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false) or v_pertenece_equipo;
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
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = auth.uid(), false) or v_pertenece_equipo;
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
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = auth.uid()
  ) into v_es_segundo;

  if not (es_admin() or coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false) or v_es_segundo) then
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

commit;
