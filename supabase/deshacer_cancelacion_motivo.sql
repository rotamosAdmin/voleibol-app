-- ============================================================
-- Feature #4 (ampliación): motivo obligatorio al deshacer una cancelación
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/4-cancelar-entrenos), posterior a haber
-- ejecutado ya supabase/cancelacion_entrenamientos.sql.
--
-- Qué hace:
--   - deshacer_cancelacion_entrenamiento(p_sesion_id, p_motivo) y
--     deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo)
--     sustituyen a las versiones sin motivo: ahora exigen un motivo de
--     deshacer ("ya_no_aplica_motivo" | "cancelado_por_error"), que se
--     guarda en historial_cancelaciones.motivo (antes quedaba nulo en las
--     filas 'deshecha').
--   - Nueva restricción en historial_cancelaciones: el motivo debe
--     pertenecer a la lista de 6 motivos de cancelación cuando
--     accion = 'cancelada', o a la lista de 2 motivos de deshacer cuando
--     accion = 'deshecha'.
--   - El cliente, tras deshacer con éxito, envía un nuevo email
--     (notificarHuecoOcupado(), ruta /api/notificar-hueco-ocupado) a todos
--     los entrenadores activos avisando de que el hueco que se había dado
--     por libre ya no lo está.
--
-- Seguro de re-ejecutar: DROP FUNCTION explícito antes de recrear (cambia
-- la firma), constraint envuelta en una comprobación de pg_constraint.
-- Envuelto en una transacción — si cualquier sentencia falla, no se aplica
-- nada.
-- ============================================================

begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'historial_cancelaciones_motivo_check'
  ) then
    alter table "public"."historial_cancelaciones"
      add constraint "historial_cancelaciones_motivo_check"
      check (
        (accion = 'cancelada' and motivo = any (array[
          'ausencia_entrenador', 'faltan_jugadores', 'problema_pabellon',
          'climatologia_adversa', 'material_insuficiente', 'otros'
        ]))
        or
        (accion = 'deshecha' and motivo = any (array[
          'ya_no_aplica_motivo', 'cancelado_por_error'
        ]))
      );
  end if;
end $$;

drop function if exists "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid);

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

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" uuid, "p_motivo" text) to "service_role";

drop function if exists "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date);

create or replace function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) returns "void"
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

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

commit;
