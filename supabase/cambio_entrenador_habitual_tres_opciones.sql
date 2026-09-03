-- Feature #79 (corrección tras probar en producción): el aviso de "sesión
-- de hoy ya reasignada" solo ofrecía dos opciones (cambiar hoy / solo
-- futuros entrenamientos) con el confirm() nativo del navegador, sin dar
-- opción real a cancelar TODA la operación sin guardar nada. Se necesita
-- una tercera opción, y para que "cancelar" no guarde el horario y luego
-- lo deje así, la comprobación pasa a hacerse ANTES de guardar el cambio de
-- entrenador habitual (no después, como en la primera versión de esta
-- feature) — por eso comprobar_reasignacion_sesion_planificada_hoy() ahora
-- recibe el entrenador candidato como parámetro en vez de leerlo de
-- horarios_recurrentes (que en ese momento todavía tendría el valor viejo).
--
-- Requiere haber ejecutado antes supabase/cambio_entrenador_habitual_sesion_hoy.sql.
-- Idempotente: puede ejecutarse varias veces sin efectos distintos.

-- La firma cambia (nuevo parámetro), así que hay que retirar la versión de
-- un solo parámetro antes de crear la nueva — si no, coexistirían las dos
-- firmas y la antigua quedaría invocable sin motivo.
DROP FUNCTION IF EXISTS "public"."comprobar_reasignacion_sesion_planificada_hoy"("uuid");

CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_recurrentes where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Se llama ANTES de guardar el cambio de entrenador habitual: por eso el
  -- candidato a nuevo entrenador se pasa como parámetro
  -- (p_nuevo_entrenador_habitual_id) en vez de leerse de
  -- horarios_recurrentes, que en este momento todavía tiene el valor
  -- antiguo — así el cliente puede ofrecer una opción real de "cancelar, no
  -- guardar nada" sin haber tocado ya la planificación.
  --
  -- Devuelve una fila solo si la sesión de HOY de este horario ('pendiente'
  -- o 'en_curso', mientras su fecha_hora no se haya alcanzado todavía) ya
  -- fue reasignada manualmente (entrenador_real_id distinto de
  -- entrenador_asignado_id) a alguien que además es distinto del candidato
  -- a nuevo entrenador habitual — si coincide con él (caso A), no hace
  -- falta preguntar nada.
  return query
  select s.id, p.nombre
  from sesiones s
  join perfiles p on p.id = s.entrenador_real_id
  where s.horario_recurrente_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;

ALTER FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "service_role";

NOTIFY pgrst, 'reload schema';
