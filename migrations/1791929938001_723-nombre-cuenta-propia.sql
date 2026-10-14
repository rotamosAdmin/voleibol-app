-- Up Migration

-- Feature #723 ("Mi cuenta" para todos los usuarios): cualquier usuario
-- corrige su propio nombre y apellidos. La única política de UPDATE sobre
-- `personas` es la de quien gestiona personas (admin, secretaría), así que a
-- un entrenador, deportista, tutor… el `update` le afectaba a 0 filas sin
-- error. En vez de una política "su propia fila" (dejaría tocar cualquier
-- columna de su persona: DNI, nacimiento, `fecha_baja`…), una función que
-- solo escribe esas tres columnas y solo de la persona de la sesión
-- (`app_persona_id()`). Los triggers de auditoría (#584) y de recálculo del
-- usuario nominal (#144) saltan igual. Devuelve si la persona existe (aunque
-- no haya cambiado nada).
CREATE FUNCTION "public"."actualizar_nombre_cuenta_propia"("p_nombre_pila" "text", "p_primer_apellido" "text", "p_segundo_apellido" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_persona_id uuid := app_persona_id();
begin
  if v_persona_id is null then
    return false;
  end if;
  if nullif(btrim(p_nombre_pila), '') is null or nullif(btrim(p_primer_apellido), '') is null then
    raise exception 'El nombre y el primer apellido son obligatorios';
  end if;

  update personas
     set nombre_pila = p_nombre_pila,
         primer_apellido = p_primer_apellido,
         segundo_apellido = nullif(btrim(p_segundo_apellido), '')
   where id = v_persona_id
     and (nombre_pila, primer_apellido, coalesce(segundo_apellido, ''))
         is distinct from (p_nombre_pila, p_primer_apellido, coalesce(nullif(btrim(p_segundo_apellido), ''), ''));

  return exists (select 1 from personas where id = v_persona_id);
end;
$$;

ALTER FUNCTION "public"."actualizar_nombre_cuenta_propia"("text", "text", "text") OWNER TO "postgres";
-- Supabase concede EXECUTE a anon/authenticated en toda función nueva de
-- public; REVOKE ... FROM PUBLIC no lo retira (techdebt #416).
REVOKE ALL ON FUNCTION "public"."actualizar_nombre_cuenta_propia"("text", "text", "text") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."actualizar_nombre_cuenta_propia"("text", "text", "text") TO "app_voleibol", "service_role";

-- Down Migration

DROP FUNCTION IF EXISTS "public"."actualizar_nombre_cuenta_propia"("text", "text", "text");
