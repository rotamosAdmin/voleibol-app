-- ============================================================
-- Bug #80: entrenador temporal no puede cancelar/deshacer una ocurrencia
-- futura de un horario planificado sin sesión generada todavía
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama bugfix/80-cancelar-entreno-cuadrante).
--
-- Motivo del cambio: cancelar_ocurrencia_horario() y
-- deshacer_cancelacion_ocurrencia() solo comprobaban es_admin() o ser
-- entrenador principal/secundario del EQUIPO del horario — no contemplaban
-- que quien lleva esa ocurrencia por asignación puede ser un tercero
-- (horarios_recurrentes.entrenador_habitual_id, calculado como "Entrenador
-- temporal" por lib/rolEntrenador.ts). Ese entrenador ya podía cancelar la
-- misma sesión una vez materializada (cancelar_entrenamiento() sí incluye
-- entrenador_real_id/entrenador_asignado_id), pero no una ocurrencia futura
-- sin sesión aún, porque solo el cuadrante permite cancelarlas y ahí no
-- había ningún camino de permiso para él.
--
-- Qué hace:
--   - cancelar_ocurrencia_horario(p_horario_id, p_fecha, p_motivo) y
--     deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo):
--     añaden entrenador_habitual_id = auth.uid() (leído del propio
--     horarios_recurrentes ya consultado) a la condición de permiso, junto
--     a es_admin() y principal/secundario del equipo — mismo criterio ya
--     usado por cancelar_entrenamiento()/deshacer_cancelacion_entrenamiento()
--     para entrenador_real_id/entrenador_asignado_id. El principal y el
--     secundario del equipo conservan exactamente el mismo permiso que ya
--     tenían.
--
-- No cambia ninguna firma ni el tipo de retorno de ninguna función (ambas
-- siguen devolviendo "void") — no hace falta DROP FUNCTION previo, un
-- CREATE OR REPLACE basta. Envuelto en una transacción — si cualquier
-- sentencia falla, no se aplica nada.
-- ============================================================

begin;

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

  if not (es_admin() or v_puede_cancelar or v_entrenador_habitual_id = auth.uid()) then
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

  if not (es_admin() or v_puede_cancelar or v_entrenador_habitual_id = auth.uid()) then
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

commit;
