-- Up Migration

-- Sub-issue 120.5 (issue #181, cierre de la épica #120 "sustituir Supabase
-- Auth"): con las 120.1-120.4 fusionadas, ya no queda ningún camino de
-- producción que dependa de que insertar en auth.users autocree un perfil
-- (la invitación de entrenadores, la última que lo necesitaba, migró en la
-- 120.4). tests/setup/seedUsuarios.ts y el resto de tests que todavía creaban
-- usuarios de prueba vía admin.auth.admin.createUser() para obtener un perfil
-- pasan a insertarlo directamente.

DROP TRIGGER "al_crear_usuario" ON "auth"."users";
DROP FUNCTION "public"."gestionar_nuevo_usuario"();

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."gestionar_nuevo_usuario"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  insert into public.perfiles (id, nombre, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', new.email), new.email);
  return new;
end;
$$;

ALTER FUNCTION "public"."gestionar_nuevo_usuario"() OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."gestionar_nuevo_usuario"() TO "anon";
GRANT ALL ON FUNCTION "public"."gestionar_nuevo_usuario"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."gestionar_nuevo_usuario"() TO "service_role";

CREATE OR REPLACE TRIGGER "al_crear_usuario" AFTER INSERT ON "auth"."users" FOR EACH ROW EXECUTE FUNCTION "public"."gestionar_nuevo_usuario"();
