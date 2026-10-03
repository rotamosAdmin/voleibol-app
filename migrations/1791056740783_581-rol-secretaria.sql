-- Up Migration

-- Feature #581 (épica #572 · Compliance RGPD): rol `secretaria` y matriz de
-- permisos por rol (lib/auth/permisos.ts). La secretaria gestiona Admin ›
-- Personas (contacto, DNI, altas, edición e invitaciones), nada más.
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";
ALTER TABLE "public"."persona_roles" ADD CONSTRAINT "persona_roles_rol_check"
    CHECK (("rol" = ANY (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])));

-- Mismo permiso `gestionarPersonas` de lib/auth/permisos.ts, para RLS:
-- admin o secretaria. Hoy el RLS de estas tablas no se aplica (la app
-- conecta como dueña de las tablas, techdebt #583); así no queda una
-- trampa cuando se aplique.
CREATE FUNCTION "public"."puede_gestionar_personas"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol in ('admin', 'secretaria')
  );
$$;

ALTER FUNCTION "public"."puede_gestionar_personas"() OWNER TO "postgres";

-- Mismo criterio de GRANT que es_admin() (la usan las políticas RLS, que se
-- evalúan con el rol de quien consulta).
REVOKE ALL ON FUNCTION "public"."puede_gestionar_personas"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "service_role";
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "anon";
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "authenticated";

DROP POLICY "Solo admin gestiona familia_tutores" ON "public"."familia_tutores";
CREATE POLICY "Admin o secretaria gestiona familia_tutores" ON "public"."familia_tutores"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

DROP POLICY "Solo admin gestiona familiares_deportista" ON "public"."familiares_deportista";
CREATE POLICY "Admin o secretaria gestiona familiares_deportista" ON "public"."familiares_deportista"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

DROP POLICY "Solo admin gestiona familias" ON "public"."familias";
CREATE POLICY "Admin o secretaria gestiona familias" ON "public"."familias"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

-- persona_roles: la secretaria asigna roles (deportista, tutor, entrenador)
-- pero no `admin` ni `secretaria` (permiso `gestionarAdministradores`).
DROP POLICY "Solo el admin gestiona persona_roles" ON "public"."persona_roles";
CREATE POLICY "Admin o secretaria gestiona persona_roles" ON "public"."persona_roles"
    USING ("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND "rol" NOT IN ('admin', 'secretaria')))
    WITH CHECK ("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND "rol" NOT IN ('admin', 'secretaria')));

DROP POLICY "Solo el admin gestiona personas" ON "public"."personas";
CREATE POLICY "Admin o secretaria gestiona personas" ON "public"."personas"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

DROP POLICY "Solo el admin gestiona usuarios" ON "public"."usuarios";
CREATE POLICY "Admin o secretaria gestiona usuarios" ON "public"."usuarios"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

DROP POLICY "Ver el propio usuario o todos si admin" ON "public"."usuarios";
CREATE POLICY "Ver el propio usuario o todos si gestiona personas" ON "public"."usuarios" FOR SELECT
    USING ((("id" = "public"."app_current_user_id"()) OR "public"."puede_gestionar_personas"()));

DROP POLICY "Ver la propia persona o todas si admin" ON "public"."personas";
CREATE POLICY "Ver la propia persona o todas si gestiona personas" ON "public"."personas" FOR SELECT
    USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "personas"."id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

DROP POLICY "Ver los propios roles o todos si admin" ON "public"."persona_roles";
CREATE POLICY "Ver los propios roles o todos si gestiona personas" ON "public"."persona_roles" FOR SELECT
    USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "persona_roles"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

-- Down Migration

DROP POLICY "Ver los propios roles o todos si gestiona personas" ON "public"."persona_roles";
CREATE POLICY "Ver los propios roles o todos si admin" ON "public"."persona_roles" FOR SELECT
    USING (("public"."es_admin"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "persona_roles"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

DROP POLICY "Ver la propia persona o todas si gestiona personas" ON "public"."personas";
CREATE POLICY "Ver la propia persona o todas si admin" ON "public"."personas" FOR SELECT
    USING (("public"."es_admin"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "personas"."id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

DROP POLICY "Ver el propio usuario o todos si gestiona personas" ON "public"."usuarios";
CREATE POLICY "Ver el propio usuario o todos si admin" ON "public"."usuarios" FOR SELECT
    USING ((("id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

DROP POLICY "Admin o secretaria gestiona usuarios" ON "public"."usuarios";
CREATE POLICY "Solo el admin gestiona usuarios" ON "public"."usuarios"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP POLICY "Admin o secretaria gestiona personas" ON "public"."personas";
CREATE POLICY "Solo el admin gestiona personas" ON "public"."personas"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP POLICY "Admin o secretaria gestiona persona_roles" ON "public"."persona_roles";
CREATE POLICY "Solo el admin gestiona persona_roles" ON "public"."persona_roles"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP POLICY "Admin o secretaria gestiona familias" ON "public"."familias";
CREATE POLICY "Solo admin gestiona familias" ON "public"."familias"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP POLICY "Admin o secretaria gestiona familiares_deportista" ON "public"."familiares_deportista";
CREATE POLICY "Solo admin gestiona familiares_deportista" ON "public"."familiares_deportista"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP POLICY "Admin o secretaria gestiona familia_tutores" ON "public"."familia_tutores";
CREATE POLICY "Solo admin gestiona familia_tutores" ON "public"."familia_tutores"
    USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP FUNCTION "public"."puede_gestionar_personas"();

-- Fallaría si queda alguna fila con rol `secretaria`: borrarlas antes a mano.
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";
ALTER TABLE "public"."persona_roles" ADD CONSTRAINT "persona_roles_rol_check"
    CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])));
