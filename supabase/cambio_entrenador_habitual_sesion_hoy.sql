-- Feature #79: cambiar el entrenador habitual de una planificación
-- respetando una reasignación ya hecha para la sesión de hoy.
--
-- Amplía el mecanismo del bug #71 (comprobar_reasignacion_sesion_planificada_hoy
-- / sincronizar_entrenador_sesion_planificada_hoy), que solo miraba sesiones
-- en estado 'pendiente' — verificado con datos reales que una sesión de hoy
-- ya reasignada y puesta 'en_curso' no disparaba ni aviso ni sincronización.
--
-- Idempotente: puede ejecutarse varias veces sin efectos distintos.

-- 1) comprobar_reasignacion_sesion_planificada_hoy: mismo tipo de retorno,
--    CREATE OR REPLACE basta (no cambia la firma ni las columnas devueltas).
CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  select entrenador_habitual_id into v_entrenador_habitual
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Devuelve una fila solo si la sesión de HOY de este horario (issue #79:
  -- 'pendiente' o 'en_curso', mientras su fecha_hora no se haya alcanzado
  -- todavía — antes solo miraba 'pendiente', así que una sesión ya abierta
  -- por el entrenador antes de su hora real quedaba invisible para este
  -- chequeo) ya fue reasignada manualmente (entrenador_real_id distinto de
  -- entrenador_asignado_id) a alguien que además es distinto del NUEVO
  -- entrenador habitual que se va a guardar — si coincide con él (caso A),
  -- no hace falta preguntar nada, sincronizar_entrenador_sesion_planificada_hoy()
  -- ya lo aplica sin más. El cliente usa el resultado de esta función para
  -- decidir si hace falta preguntar al admin (caso B) antes de llamar a esa
  -- función.
  return query
  select s.id, p.nombre
  from sesiones s
  join perfiles p on p.id = s.entrenador_real_id
  where s.horario_recurrente_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from v_entrenador_habitual;
end;
$$;

ALTER FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid") OWNER TO "postgres";

-- 2) sincronizar_entrenador_sesion_planificada_hoy: cambia el tipo de
--    retorno (de void a TABLE), así que hace falta DROP explícito antes de
--    recrearla (mismo patrón ya usado en el esquema para estos casos).
DROP FUNCTION IF EXISTS "public"."sincronizar_entrenador_sesion_planificada_hoy"("uuid", boolean);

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
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Localiza la sesión de HOY de este horario mientras no haya arrancado
  -- todavía: 'pendiente' o 'en_curso' (issue #79 amplía desde solo
  -- 'pendiente' — un entrenador puede haber abierto la pantalla de sesión
  -- antes de la hora real), y solo si su fecha_hora de inicio aún no se ha
  -- alcanzado. Una sesión ya iniciada (independientemente de su estado) o
  -- cancelada se deja tal cual — no es un descuido, es el criterio de
  -- aceptación de la issue.
  select s.id, s.entrenador_asignado_id, s.entrenador_real_id,
         s.equipo_id, s.cancha_id, s.fecha_hora
    into v_sesion
    from sesiones s
   where s.horario_recurrente_id = p_horario_id
     and s.estado in ('pendiente', 'en_curso')
     and now() < s.fecha_hora
     and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date;

  if not found then
    return;
  end if;

  -- Caso A (el nuevo entrenador habitual ya lleva la sesión de hoy) y el
  -- caso sin reasignación previa se sincronizan siempre, sin preguntar. El
  -- caso B (reasignada a un tercero distinto del nuevo habitual) solo se
  -- sincroniza si el admin ha confirmado explícitamente
  -- (p_deshacer_reasignacion = true) — ver
  -- comprobar_reasignacion_sesion_planificada_hoy(), que se llama antes
  -- desde el cliente para saber si hace falta preguntar. Ningún caso
  -- registra nada en historial_reasignaciones: es una decisión
  -- administrativa sobre la planificación, no una reasignación voluntaria
  -- del entrenador.
  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

  -- Solo se notifica al entrenador saliente cuando de verdad se sustituye
  -- una reasignación manual previa a un tercero distinto (caso B, "cambiar
  -- también esta sesión") — nunca en el caso A ni cuando no había
  -- reasignación previa, ni cuando el admin elige "solo para las
  -- siguientes" (p_deshacer_reasignacion = false).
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
    from perfiles p
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where p.id = v_entrenador_habitual;
  end if;
end;
$$;

ALTER FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "service_role";

NOTIFY pgrst, 'reload schema';
