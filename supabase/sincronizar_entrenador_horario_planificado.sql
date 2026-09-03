-- ============================================================
-- Bug #71: cambiar el entrenador de un horario planificado no se
-- refleja en la vista de entrenador
-- ============================================================
-- Causa: asegurarSesionesDeHoy() (lib/generarSesiones.ts) materializa la
-- sesión de hoy con un upsert `ON CONFLICT ... DO NOTHING`
-- (ignoreDuplicates: true) sobre la restricción única
-- (horario_recurrente_id, fecha_hora). Si la sesión de hoy ya existía
-- (porque el entrenador anterior ya había entrado a /entrenador antes de
-- que el admin cambiara horarios_recurrentes.entrenador_habitual_id), el
-- cambio de entrenador nunca llega a esa sesión: entrenador_asignado_id y
-- entrenador_real_id se quedan con el entrenador antiguo para siempre —
-- el nuevo entrenador no la ve en su lista de hoy, y el antiguo la sigue
-- viendo pese a que ya no le corresponde.
--
-- Además, entrenador_asignado_id / entrenador_real_id NO son alcanzables
-- con un .update() directo desde el cliente (deuda técnica #50 acotó el
-- GRANT UPDATE de "sesiones" a otras columnas), así que la sincronización
-- tiene que pasar por una función SECURITY DEFINER, como el resto de
-- escrituras sensibles de este esquema.
--
-- Qué hace este script (dos funciones nuevas, ambas solo para admin):
--   - comprobar_reasignacion_sesion_planificada_hoy(p_horario_id): de
--     solo lectura. Devuelve una fila (con el nombre de quien la lleva
--     ahora) si la sesión de hoy de ese horario sigue 'pendiente' y YA
--     fue reasignada manualmente (reasignar_sesion()) a alguien distinto
--     del entrenador habitual original. El cliente la llama antes de
--     aplicar el cambio de entrenador, para saber si hace falta
--     preguntar al admin qué hacer.
--   - sincronizar_entrenador_sesion_planificada_hoy(p_horario_id,
--     p_deshacer_reasignacion): aplica el cambio. Si la sesión de hoy no
--     había sido reasignada manualmente, sincroniza siempre
--     entrenador_asignado_id y entrenador_real_id con el nuevo
--     entrenador_habitual_id, sin preguntar. Si SÍ había una reasignación
--     manual, la sesión se deja completamente intacta salvo que
--     p_deshacer_reasignacion = true — decisión explícita del admin,
--     nunca automática. En cualquier caso, solo toca sesiones 'pendiente'
--     de HOY: una sesión ya en curso, finalizada o cancelada no se
--     modifica.
--
-- Uso desde el cliente (app/admin/horarios/FilaHorario.tsx y
-- app/admin/equipos/[id]/FilaHorarioEquipo.tsx): tras guardar el cambio
-- de entrenador_habitual_id, si comprobar_reasignacion_sesion_planificada_hoy
-- devuelve una fila, se pregunta con confirm() si se quiere deshacer esa
-- reasignación; el resultado (true/false) se pasa tal cual a
-- sincronizar_entrenador_sesion_planificada_hoy.
--
-- Seguro de re-ejecutar. Envuelto en una transacción — si cualquier
-- sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" uuid) returns table("sesion_id" uuid, "entrenador_real_nombre" text)
    language "plpgsql" stable security definer
    set "search_path" to 'public'
    as $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  return query
  select s.id, p.nombre
  from sesiones s
  join perfiles p on p.id = s.entrenador_real_id
  where s.horario_recurrente_id = p_horario_id
    and s.estado = 'pendiente'
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id;
end;
$$;

alter function "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" uuid) owner to "postgres";

grant all on function "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" uuid) to "anon";
grant all on function "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" uuid) to "authenticated";
grant all on function "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" uuid) to "service_role";

create or replace function "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" uuid, "p_deshacer_reasignacion" boolean default false) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_entrenador_habitual uuid;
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

  update sesiones
     set entrenador_asignado_id = v_entrenador_habitual,
         entrenador_real_id = v_entrenador_habitual
   where horario_recurrente_id = p_horario_id
     and estado = 'pendiente'
     and (fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
     and (
       p_deshacer_reasignacion
       or entrenador_real_id is not distinct from entrenador_asignado_id
     );
end;
$$;

alter function "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" uuid, "p_deshacer_reasignacion" boolean) owner to "postgres";

grant all on function "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" uuid, "p_deshacer_reasignacion" boolean) to "anon";
grant all on function "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" uuid, "p_deshacer_reasignacion" boolean) to "authenticated";
grant all on function "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" uuid, "p_deshacer_reasignacion" boolean) to "service_role";

commit;
