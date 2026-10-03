-- Up Migration

-- Feature #583 (épica #572 · Compliance RGPD): RLS real en Postgres.
--
-- Hasta ahora la app conectaba como `postgres`, dueño de las tablas, así que
-- ninguna política se aplicaba (RLS decorativo, issue #181). Desde aquí la
-- app conecta con `app_voleibol`: no es dueño ni tiene BYPASSRLS, así que
-- las políticas se le aplican siempre. No hace falta FORCE ROW LEVEL
-- SECURITY: FORCE solo afecta al dueño, que es justo quien debe seguir
-- saltándoselo (migraciones y funciones SECURITY DEFINER).
--
-- El rol se crea sin LOGIN y sin contraseña: la contraseña nunca va en una
-- migración. Se activa a mano en cada entorno (ver docs/CI.md):
--   ALTER ROLE app_voleibol WITH LOGIN PASSWORD '...';
--
-- Identidad en cada transacción (lib/db/conTransaccion.ts):
-- - `app.current_user_id` → app_current_user_id(): usuario con sesión.
-- - `app.contexto = 'sistema'` → app_es_sistema(): proceso sin usuario
--   (login, sesión, tokens, crons, avisos, páginas públicas).
--
-- Alcance (decidido con la usuaria): políticas reales por club y rol solo en
-- las tablas de datos personales. El resto queda con una política permisiva
-- para `app_voleibol`, que conserva el comportamiento actual (pendiente en
-- docs/TODO.md).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_voleibol') THEN
    CREATE ROLE app_voleibol NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO app_voleibol;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_voleibol;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_voleibol;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_voleibol;
REVOKE ALL ON TABLE public.pgmigrations FROM app_voleibol;
REVOKE ALL ON SEQUENCE public.pgmigrations_id_seq FROM app_voleibol;

-- Las tablas y funciones que creen migraciones futuras (como `postgres`)
-- nacen ya accesibles para la app. Ojo: una tabla nueva con RLS activo y sin
-- política para `app_voleibol` queda invisible para la app
-- (tests/rpc/rlsReal.test.ts lo comprueba).
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_voleibol;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_voleibol;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO app_voleibol;

-- Funciones de apoyo de las políticas. SECURITY DEFINER (dueño `postgres`,
-- sin FORCE) para que leer `usuarios`/`personas` desde una política no
-- vuelva a pasar por las políticas de esas mismas tablas.

CREATE FUNCTION public.app_es_sistema() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select coalesce(current_setting('app.contexto', true), '') = 'sistema'
$$;

ALTER FUNCTION public.app_es_sistema() OWNER TO postgres;

CREATE FUNCTION public.app_persona_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select u.persona_id from usuarios u where u.id = app_current_user_id()
$$;

ALTER FUNCTION public.app_persona_id() OWNER TO postgres;

CREATE FUNCTION public.app_club_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p.club_id
    from usuarios u
    join personas p on p.id = u.persona_id
   where u.id = app_current_user_id()
$$;

ALTER FUNCTION public.app_club_id() OWNER TO postgres;

CREATE FUNCTION public.persona_es_de_mi_club(p_persona_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from personas p where p.id = p_persona_id and p.club_id = app_club_id()
  )
$$;

ALTER FUNCTION public.persona_es_de_mi_club(uuid) OWNER TO postgres;

CREATE FUNCTION public.familia_es_de_mi_club(p_familia_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from familias f where f.id = p_familia_id and f.club_id = app_club_id()
  )
$$;

ALTER FUNCTION public.familia_es_de_mi_club(uuid) OWNER TO postgres;

-- Mismo criterio que el resto de funciones internas (issue #308): sin
-- EXECUTE para PUBLIC/anon/authenticated, solo para quien evalúa las
-- políticas (la app) y service_role.
REVOKE ALL ON FUNCTION public.app_es_sistema() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_persona_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_club_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.persona_es_de_mi_club(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.familia_es_de_mi_club(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_es_sistema() TO app_voleibol, service_role;
GRANT EXECUTE ON FUNCTION public.app_persona_id() TO app_voleibol, service_role;
GRANT EXECUTE ON FUNCTION public.app_club_id() TO app_voleibol, service_role;
GRANT EXECUTE ON FUNCTION public.persona_es_de_mi_club(uuid) TO app_voleibol, service_role;
GRANT EXECUTE ON FUNCTION public.familia_es_de_mi_club(uuid) TO app_voleibol, service_role;

-- Tablas no sensibles: acceso completo para la app, como hasta ahora. Se
-- recorre el catálogo en vez de listar las ~35 tablas a mano.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
       AND c.relrowsecurity
       AND c.relname NOT IN (
         'pgmigrations',
         'personas', 'usuarios', 'persona_roles', 'datos_federativos_persona',
         'familias', 'familia_tutores', 'familiares_deportista',
         'aceptaciones_textos_legales'
       )
  LOOP
    EXECUTE format(
      'CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON public.%I TO app_voleibol USING (true) WITH CHECK (true)',
      t
    );
  END LOOP;
END
$$;

-- Tablas sensibles: fuera las políticas antiguas (sin rol, pensadas para
-- PostgREST) y dentro las reales, solo para `app_voleibol`. anon y
-- authenticated se quedan sin ninguna política: no ven nada.

DROP POLICY "Admin o secretaria gestiona personas" ON public.personas;
DROP POLICY "Ver la propia persona o todas si gestiona personas" ON public.personas;
DROP POLICY "Admin o secretaria gestiona usuarios" ON public.usuarios;
DROP POLICY "Ver el propio usuario o todos si gestiona personas" ON public.usuarios;
DROP POLICY "Admin o secretaria gestiona persona_roles" ON public.persona_roles;
DROP POLICY "Ver los propios roles o todos si gestiona personas" ON public.persona_roles;
DROP POLICY "Admin o secretaria gestiona datos_federativos_persona" ON public.datos_federativos_persona;
DROP POLICY "Ver los propios datos federativos o todos si gestiona personas" ON public.datos_federativos_persona;
DROP POLICY "Admin o secretaria gestiona familias" ON public.familias;
DROP POLICY "Lectura para autenticados" ON public.familias;
DROP POLICY "Admin o secretaria gestiona familia_tutores" ON public.familia_tutores;
DROP POLICY "Lectura para autenticados" ON public.familia_tutores;
DROP POLICY "Admin o secretaria gestiona familiares_deportista" ON public.familiares_deportista;
DROP POLICY "Lectura para autenticados" ON public.familiares_deportista;

-- personas: cualquier usuario ve las personas de su club (nombres de
-- compañeros, entrenadores, tutores...); solo admin/secretaría las gestiona.
CREATE POLICY "Ver las personas del propio club" ON public.personas FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR club_id = app_club_id());

CREATE POLICY "Admin o secretaria gestiona las personas de su club" ON public.personas TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND puede_gestionar_personas()));

-- usuarios: mismo criterio, por el club de su persona; cada usuario puede
-- además actualizar su propia fila (contraseña, último acceso).
CREATE POLICY "Ver los usuarios del propio club" ON public.usuarios FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR id = app_current_user_id() OR persona_es_de_mi_club(persona_id));

CREATE POLICY "Admin o secretaria gestiona los usuarios de su club" ON public.usuarios TO app_voleibol
    USING (app_es_sistema() OR (persona_es_de_mi_club(persona_id) AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (persona_es_de_mi_club(persona_id) AND puede_gestionar_personas()));

CREATE POLICY "Cada usuario actualiza su propia fila" ON public.usuarios FOR UPDATE TO app_voleibol
    USING (id = app_current_user_id())
    WITH CHECK (id = app_current_user_id());

-- persona_roles: secretaría no puede dar ni quitar admin/secretaría
-- (feature #581).
CREATE POLICY "Ver los roles del propio club" ON public.persona_roles FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR club_id = app_club_id());

CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria'])))))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND (es_admin() OR (puede_gestionar_personas() AND rol <> ALL (ARRAY['admin', 'secretaria'])))));

-- datos_federativos_persona (DNI): solo la propia persona y admin/secretaría
-- de su club.
CREATE POLICY "Ver los propios datos federativos o los del club si gestiona personas" ON public.datos_federativos_persona FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR persona_id = app_persona_id() OR (persona_es_de_mi_club(persona_id) AND puede_gestionar_personas()));

CREATE POLICY "Admin o secretaria gestiona los datos federativos de su club" ON public.datos_federativos_persona TO app_voleibol
    USING (app_es_sistema() OR (persona_es_de_mi_club(persona_id) AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (persona_es_de_mi_club(persona_id) AND puede_gestionar_personas()));

-- familias y sus vínculos.
CREATE POLICY "Ver las familias del propio club" ON public.familias FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR club_id = app_club_id());

CREATE POLICY "Admin o secretaria gestiona las familias de su club" ON public.familias TO app_voleibol
    USING (app_es_sistema() OR (club_id = app_club_id() AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (club_id = app_club_id() AND puede_gestionar_personas()));

CREATE POLICY "Ver los tutores de las familias del propio club" ON public.familia_tutores FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR familia_es_de_mi_club(familia_id));

CREATE POLICY "Admin o secretaria gestiona los tutores de su club" ON public.familia_tutores TO app_voleibol
    USING (app_es_sistema() OR (familia_es_de_mi_club(familia_id) AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (familia_es_de_mi_club(familia_id) AND puede_gestionar_personas()));

CREATE POLICY "Ver los deportistas de las familias del propio club" ON public.familiares_deportista FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR familia_es_de_mi_club(familia_id));

CREATE POLICY "Admin o secretaria gestiona los deportistas de las familias de su club" ON public.familiares_deportista TO app_voleibol
    USING (app_es_sistema() OR (familia_es_de_mi_club(familia_id) AND puede_gestionar_personas()))
    WITH CHECK (app_es_sistema() OR (familia_es_de_mi_club(familia_id) AND puede_gestionar_personas()));

-- aceptaciones_textos_legales (feature #578): cada usuario registra y ve sus
-- propios acuses; admin/secretaría ven los de su club. Sin UPDATE (ya lo
-- bloquea un trigger) ni DELETE (solo por CASCADE, que no pasa por RLS).
-- La política "Sin acceso vía PostgREST" (anon/authenticated) se mantiene.
CREATE POLICY "Ver los propios acuses o los del club si gestiona personas" ON public.aceptaciones_textos_legales FOR SELECT TO app_voleibol
    USING (app_es_sistema() OR usuario_id = app_current_user_id() OR (club_id = app_club_id() AND puede_gestionar_personas()));

CREATE POLICY "Cada usuario registra sus propios acuses" ON public.aceptaciones_textos_legales FOR INSERT TO app_voleibol
    WITH CHECK (app_es_sistema() OR (usuario_id = app_current_user_id() AND club_id = app_club_id()));

-- Down Migration

DROP POLICY "Cada usuario registra sus propios acuses" ON public.aceptaciones_textos_legales;
DROP POLICY "Ver los propios acuses o los del club si gestiona personas" ON public.aceptaciones_textos_legales;
DROP POLICY "Admin o secretaria gestiona los deportistas de las familias de su club" ON public.familiares_deportista;
DROP POLICY "Ver los deportistas de las familias del propio club" ON public.familiares_deportista;
DROP POLICY "Admin o secretaria gestiona los tutores de su club" ON public.familia_tutores;
DROP POLICY "Ver los tutores de las familias del propio club" ON public.familia_tutores;
DROP POLICY "Admin o secretaria gestiona las familias de su club" ON public.familias;
DROP POLICY "Ver las familias del propio club" ON public.familias;
DROP POLICY "Admin o secretaria gestiona los datos federativos de su club" ON public.datos_federativos_persona;
DROP POLICY "Ver los propios datos federativos o los del club si gestiona personas" ON public.datos_federativos_persona;
DROP POLICY "Admin o secretaria gestiona los roles de su club" ON public.persona_roles;
DROP POLICY "Ver los roles del propio club" ON public.persona_roles;
DROP POLICY "Cada usuario actualiza su propia fila" ON public.usuarios;
DROP POLICY "Admin o secretaria gestiona los usuarios de su club" ON public.usuarios;
DROP POLICY "Ver los usuarios del propio club" ON public.usuarios;
DROP POLICY "Admin o secretaria gestiona las personas de su club" ON public.personas;
DROP POLICY "Ver las personas del propio club" ON public.personas;

CREATE POLICY "Admin o secretaria gestiona datos_federativos_persona" ON "public"."datos_federativos_persona" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Admin o secretaria gestiona familia_tutores" ON "public"."familia_tutores" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Admin o secretaria gestiona familiares_deportista" ON "public"."familiares_deportista" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Admin o secretaria gestiona familias" ON "public"."familias" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Admin o secretaria gestiona persona_roles" ON "public"."persona_roles" USING (("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text"]))))) WITH CHECK (("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text"])))));
CREATE POLICY "Admin o secretaria gestiona personas" ON "public"."personas" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Admin o secretaria gestiona usuarios" ON "public"."usuarios" USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());
CREATE POLICY "Lectura para autenticados" ON "public"."familia_tutores" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."familiares_deportista" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."familias" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Ver el propio usuario o todos si gestiona personas" ON "public"."usuarios" FOR SELECT USING ((("id" = "public"."app_current_user_id"()) OR "public"."puede_gestionar_personas"()));
CREATE POLICY "Ver la propia persona o todas si gestiona personas" ON "public"."personas" FOR SELECT USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "personas"."id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));
CREATE POLICY "Ver los propios datos federativos o todos si gestiona personas" ON "public"."datos_federativos_persona" FOR SELECT USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "datos_federativos_persona"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));
CREATE POLICY "Ver los propios roles o todos si gestiona personas" ON "public"."persona_roles" FOR SELECT USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "persona_roles"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_policies
     WHERE schemaname = 'public' AND policyname = 'Acceso de la aplicación (RLS real pendiente)'
  LOOP
    EXECUTE format('DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON public.%I', t);
  END LOOP;
END
$$;

DROP FUNCTION public.familia_es_de_mi_club(uuid);
DROP FUNCTION public.persona_es_de_mi_club(uuid);
DROP FUNCTION public.app_club_id();
DROP FUNCTION public.app_persona_id();
DROP FUNCTION public.app_es_sistema();

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM app_voleibol;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE USAGE, SELECT ON SEQUENCES FROM app_voleibol;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM app_voleibol;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM app_voleibol;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM app_voleibol;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM app_voleibol;
REVOKE USAGE ON SCHEMA public FROM app_voleibol;
DROP ROLE app_voleibol;
