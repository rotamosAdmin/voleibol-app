-- Up Migration

-- Techdebt #1041 (auditoría de seguridad #1033): RLS de mínimo privilegio
-- para los datos personales. Hasta ahora cualquier cuenta del club leía, a
-- nivel de base, el contacto de todas las personas, todas las familias y
-- todas las filas de `usuarios` (con `password_hash` y `google_id`), y
-- actualizaba toda su propia fila de `usuarios`. Ese día en que una consulta
-- nueva olvide un filtro (o aparezca una inyección) no debe filtrarse el club.
--
-- 1. Credenciales: `password_hash` y `google_id` salen de `usuarios` a
--    `credenciales_usuario`, que solo toca el camino de sistema (como
--    `tokens_credencial`). Quien gestiona personas solo puede *fijar* una
--    contraseña, con `fijar_contrasena_usuario()`; nadie las lee.
-- 2. `usuarios` deja de tener la política de actualización de la propia
--    fila: `activo`, `debe_cambiar_contrasena` y `email` solo los cambia
--    quien gestiona personas o el camino de sistema.
-- 3. Contacto de `personas` (`telefono`, `email`, `direccion`,
--    `fecha_nacimiento`, `fecha_nacimiento_solo_anio`,
--    `mayor_de_14_sin_fecha`) y `usuarios.email`: sin privilegio `SELECT`
--    para `app_voleibol` en esas columnas. Se leen por `personas_completas` y
--    `usuarios_completos` (vistas del dueño, sin `security_invoker`, de solo
--    lectura) que devuelven la fila a quien gestiona personas, a la propia
--    persona y a quien está a su cargo, y al camino de sistema. El nombre y
--    el resto de columnas siguen visibles para todo el club (listas de
--    equipo, entrenadores, convocatorias).
-- 4. `familias`, `familia_tutores` y `familiares_deportista`: quien no
--    gestiona personas solo ve su propia familia (`familia_propia()`).
-- 5. El entrenador ve la edad de las deportistas de sus equipos y el
--    teléfono de sus tutores (feature #605) con
--    `contacto_deportistas_equipo()`, no con una política más ancha.
--
-- Una columna nueva de `personas` o `usuarios` nace sin `SELECT` para
-- `app_voleibol`: hay que concederlo a propósito (lo comprueba
-- tests/rpc/rlsRealDatosPersonales.test.ts).

-- 1. Credenciales ------------------------------------------------------------

CREATE TABLE "public"."credenciales_usuario" (
    "usuario_id" "uuid" NOT NULL,
    "password_hash" "text",
    "google_id" "text",
    CONSTRAINT "credenciales_usuario_pkey" PRIMARY KEY ("usuario_id"),
    CONSTRAINT "credenciales_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE
);

INSERT INTO "public"."credenciales_usuario" ("usuario_id", "password_hash", "google_id")
SELECT "id", "password_hash", "google_id"
  FROM "public"."usuarios"
 WHERE "password_hash" IS NOT NULL OR "google_id" IS NOT NULL;

CREATE UNIQUE INDEX "credenciales_usuario_google_id_unico" ON "public"."credenciales_usuario" USING "btree" ("google_id") WHERE ("google_id" IS NOT NULL);

ALTER TABLE "public"."credenciales_usuario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Solo el camino de sistema" ON "public"."credenciales_usuario" TO "app_voleibol" USING ((SELECT "public"."app_es_sistema"())) WITH CHECK ((SELECT "public"."app_es_sistema"()));
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."credenciales_usuario" TO "authenticated", "anon" USING (false);

ALTER TABLE "public"."usuarios" DROP COLUMN "password_hash";
ALTER TABLE "public"."usuarios" DROP COLUMN "google_id";

CREATE OR REPLACE FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_persona_id uuid;
BEGIN
  SELECT persona_id INTO v_persona_id FROM usuarios WHERE id = p_usuario_id;
  IF v_persona_id IS NULL THEN
    RETURN false;
  END IF;

  -- El camino de sistema (login, enlaces de recuperación e invitación,
  -- instalador) o quien gestiona personas en su club; una secretaría no toca
  -- las cuentas de quien tiene un rol de dirección (igual que en
  -- `persona_roles`).
  IF NOT (
    app_es_sistema()
    OR (
      puede_gestionar_personas()
      AND persona_es_de_mi_club(v_persona_id)
      AND (
        es_admin()
        OR NOT EXISTS (
          SELECT 1 FROM persona_roles pr
           WHERE pr.persona_id = v_persona_id
             AND pr.rol IN ('admin', 'secretaria', 'director_tecnico', 'responsable_material')
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Sin permiso para fijar la contraseña de esta cuenta' USING ERRCODE = '42501';
  END IF;

  INSERT INTO credenciales_usuario (usuario_id, password_hash)
  VALUES (p_usuario_id, p_password_hash)
  ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash;

  -- `p_debe_cambiar` NULL deja la marca como está.
  UPDATE usuarios SET debe_cambiar_contrasena = coalesce(p_debe_cambiar, debe_cambiar_contrasena) WHERE id = p_usuario_id;
  RETURN true;
END
$$;

ALTER FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean) TO "app_voleibol";

-- Qué métodos de acceso tiene una cuenta, sin dejar leer la credencial: el
-- sistema, la propia cuenta o quien gestiona personas en su club.
CREATE OR REPLACE FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") RETURNS TABLE("tiene_contrasena" boolean, "tiene_google" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.password_hash is not null, c.google_id is not null
    from usuarios u
    left join credenciales_usuario c on c.usuario_id = u.id
   where u.id = p_usuario_id
     and (
       app_es_sistema()
       or u.id = app_current_user_id()
       or (puede_gestionar_personas() and persona_es_de_mi_club(u.persona_id))
     )
$$;

ALTER FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "app_voleibol";

-- 2. Una cuenta ya no actualiza su propia fila ------------------------------

DROP POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios";

-- 3. Contacto de personas y usuarios ----------------------------------------

REVOKE SELECT ON TABLE "public"."personas" FROM "app_voleibol";
GRANT SELECT ("id", "club_id", "created_at", "nombre_pila", "primer_apellido", "segundo_apellido", "nombre", "fecha_baja", "suprimida_en") ON TABLE "public"."personas" TO "app_voleibol";

REVOKE SELECT ON TABLE "public"."usuarios" FROM "app_voleibol";
GRANT SELECT ("id", "activo", "created_at", "persona_id", "ultimo_login_en", "username", "debe_cambiar_contrasena") ON TABLE "public"."usuarios" TO "app_voleibol";

CREATE OR REPLACE VIEW "public"."personas_completas" AS
 SELECT "p"."id",
    "p"."club_id",
    "p"."created_at",
    "p"."nombre_pila",
    "p"."primer_apellido",
    "p"."segundo_apellido",
    "p"."nombre",
    "p"."fecha_baja",
    "p"."suprimida_en",
    "p"."fecha_nacimiento",
    "p"."fecha_nacimiento_solo_anio",
    "p"."mayor_de_14_sin_fecha",
    "p"."telefono",
    "p"."email",
    "p"."direccion"
   FROM "public"."personas" "p"
  WHERE (( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (("p"."club_id" = ( SELECT "public"."app_club_id"() AS "app_club_id")) AND (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") OR "public"."persona_propia_o_a_cargo"("p"."id"))));

ALTER VIEW "public"."personas_completas" OWNER TO "postgres";
REVOKE ALL ON TABLE "public"."personas_completas" FROM PUBLIC, "anon", "authenticated", "app_voleibol";
GRANT SELECT ON TABLE "public"."personas_completas" TO "app_voleibol";

CREATE OR REPLACE VIEW "public"."usuarios_completos" AS
 SELECT "u"."id",
    "u"."email",
    "u"."activo",
    "u"."created_at",
    "u"."persona_id",
    "u"."ultimo_login_en",
    "u"."username",
    "u"."debe_cambiar_contrasena"
   FROM "public"."usuarios" "u"
  WHERE (( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ("u"."id" = ( SELECT "public"."app_current_user_id"() AS "app_current_user_id")) OR (( SELECT "public"."puede_gestionar_personas"() AS "puede_gestionar_personas") AND "public"."persona_es_de_mi_club"("u"."persona_id")));

ALTER VIEW "public"."usuarios_completos" OWNER TO "postgres";
REVOKE ALL ON TABLE "public"."usuarios_completos" FROM PUBLIC, "anon", "authenticated", "app_voleibol";
GRANT SELECT ON TABLE "public"."usuarios_completos" TO "app_voleibol";

-- 4. Familias ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."familia_propia"("p_familia_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from familia_tutores ft
     where ft.familia_id = p_familia_id and ft.persona_id = app_persona_id()
  ) or exists (
    select 1 from familiares_deportista fd
     where fd.familia_id = p_familia_id and fd.persona_deportista_id = app_persona_id()
  )
$$;

ALTER FUNCTION "public"."familia_propia"("p_familia_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."familia_propia"("p_familia_id" "uuid") TO "app_voleibol";

DROP POLICY "Ver las familias del propio club" ON "public"."familias";
DROP POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores";
DROP POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista";

CREATE POLICY "Ver la propia familia" ON "public"."familias" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR (("club_id" = (SELECT "public"."app_club_id"())) AND (SELECT "public"."familia_propia"("familias"."id")))));
CREATE POLICY "Ver los tutores de la propia familia" ON "public"."familia_tutores" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR ((SELECT "public"."familia_es_de_mi_club"("familia_tutores"."familia_id")) AND (SELECT "public"."familia_propia"("familia_tutores"."familia_id")))));
CREATE POLICY "Ver los hijos de la propia familia" ON "public"."familiares_deportista" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR ((SELECT "public"."familia_es_de_mi_club"("familiares_deportista"."familia_id")) AND (SELECT "public"."familia_propia"("familiares_deportista"."familia_id")))));

-- 5. Contacto de las deportistas de un equipo, para su entrenador --------------

CREATE OR REPLACE FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") RETURNS TABLE("persona_id" "uuid", "fecha_nacimiento" "date", "telefonos" "text"[])
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select ed.persona_id,
         p.fecha_nacimiento,
         coalesce(array_agg(distinct t.telefono) filter (where t.telefono is not null), '{}')::text[]
    from equipo_deportistas ed
    join personas p on p.id = ed.persona_id
    left join familiares_deportista fd on fd.persona_deportista_id = p.id
    left join familias f on f.id = fd.familia_id and f.activo
    left join familia_tutores ft on ft.familia_id = f.id
    left join personas t on t.id = ft.persona_id and t.fecha_baja is null and btrim(t.telefono) <> ''
   where ed.equipo_id = p_equipo_id
     and ed.fecha_baja is null
     and entrena_equipo(p_equipo_id)
     and exists (
       select 1 from usuarios u
         join persona_roles pr on pr.persona_id = u.persona_id
        where u.id = app_current_user_id() and pr.rol = 'entrenador'
     )
   group by ed.persona_id, p.fecha_nacimiento
$$;

ALTER FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid") TO "app_voleibol";

-- Down Migration

DROP FUNCTION IF EXISTS "public"."contacto_deportistas_equipo"("p_equipo_id" "uuid");

DROP POLICY "Ver la propia familia" ON "public"."familias";
DROP POLICY "Ver los tutores de la propia familia" ON "public"."familia_tutores";
DROP POLICY "Ver los hijos de la propia familia" ON "public"."familiares_deportista";
DROP FUNCTION IF EXISTS "public"."familia_propia"("p_familia_id" "uuid");

CREATE POLICY "Ver las familias del propio club" ON "public"."familias" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR ("club_id" = (SELECT "public"."app_club_id"()))));
CREATE POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR (SELECT "public"."familia_es_de_mi_club"("familia_tutores"."familia_id"))));
CREATE POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista" FOR SELECT TO "app_voleibol"
  USING (((SELECT "public"."app_es_sistema"()) OR (SELECT "public"."familia_es_de_mi_club"("familiares_deportista"."familia_id"))));

DROP VIEW IF EXISTS "public"."usuarios_completos";
DROP VIEW IF EXISTS "public"."personas_completas";
GRANT SELECT ON TABLE "public"."usuarios" TO "app_voleibol";
GRANT SELECT ON TABLE "public"."personas" TO "app_voleibol";

CREATE POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios" FOR UPDATE TO "app_voleibol"
  USING (("id" = (SELECT "public"."app_current_user_id"()))) WITH CHECK (("id" = (SELECT "public"."app_current_user_id"())));

DROP FUNCTION IF EXISTS "public"."estado_credenciales_usuario"("p_usuario_id" "uuid");
DROP FUNCTION IF EXISTS "public"."fijar_contrasena_usuario"("p_usuario_id" "uuid", "p_password_hash" "text", "p_debe_cambiar" boolean);

ALTER TABLE "public"."usuarios" ADD COLUMN "password_hash" "text";
ALTER TABLE "public"."usuarios" ADD COLUMN "google_id" "text";
UPDATE "public"."usuarios" u
   SET "password_hash" = c."password_hash", "google_id" = c."google_id"
  FROM "public"."credenciales_usuario" c
 WHERE c."usuario_id" = u."id";
CREATE UNIQUE INDEX "usuarios_google_id_unico" ON "public"."usuarios" USING "btree" ("google_id") WHERE ("google_id" IS NOT NULL);

DROP TABLE "public"."credenciales_usuario";
