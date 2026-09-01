-- ============================================================
-- ROLLBACK — Bug #2: Sesiones puntuales superpuestas
-- ============================================================
-- Deshace fix_sesiones_puntuales_superpuestas.sql: deja las funciones
-- exactamente como estaban antes del fix, y elimina el trigger y la
-- función nuevos.
--
-- IMPORTANTE — esto revierte el CÓDIGO (funciones/trigger), no los DATOS
-- que ese código ya haya escrito mientras estuvo activo. Si el fix llegó a
-- marcar conflicto_aviso o crear alguna incidencia de tipo
-- 'conflicto_horario' antes de hacer este rollback, esas filas se quedan
-- tal cual — revisarlas a mano si hace falta limpiarlas.
--
-- IMPORTANTE 2 — este rollback borra cancelar_entrenamiento() y
-- borrar_horario_recurrente(). Si lo ejecutas SIN revertir también el
-- código de la app, dos botones dejarán de funcionar (error "function does
-- not exist"): "Cancelar este entrenamiento" (PantallaSesion.tsx) y
-- "Borrar" en un horario recurrente (FilaHorarioEquipo.tsx / FilaHorario.tsx).
-- Revierte los commits correspondientes en el repositorio a la vez que este
-- script, o comenta las secciones 2 y 3 de aquí abajo si solo quieres
-- deshacer la detección de conflictos y dejar esas RPC como están.
--
-- Envuelto en una transacción: si algo falla, no se aplica nada.
-- ============================================================

begin;

-- 1) Quitar el trigger nuevo y su función.
drop trigger if exists "al_generar_sesion_recurrente_comprobar_conflicto" on "public"."sesiones";
drop function if exists "public"."comprobar_conflicto_al_generar_sesion"();

-- 2) Quitar las RPC de cancelación/borrado con resolución de conflictos, y
--    el helper que comparten (ver aviso "IMPORTANTE 2" arriba antes de
--    descomentar/ejecutar).
drop function if exists "public"."cancelar_entrenamiento"("p_sesion_id" "uuid");
drop function if exists "public"."borrar_horario_recurrente"("p_horario_id" "uuid");
drop function if exists "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid");

-- 3) comprobar_conflicto_horario: versión anterior (solo consultaba "sesiones").
create or replace function "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer default 90) returns table("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text")
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select s.id, eq.nombre, to_char(s.fecha_hora, 'HH24:MI')
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where s.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90));
$$;

alter function "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer) owner to "postgres";


-- 4) crear_entrenamiento_puntual: versión anterior (sin chequeo de
--    horarios_recurrentes, sin marcar la propia sesión nueva).
create or replace function "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer default 90, "p_tipo_balon" "text" default 'v4000'::"text") returns "uuid"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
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
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora, 'HH24:MI') || ').'
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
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

commit;
