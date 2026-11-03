-- Up Migration

-- Techdebt #1056 (auditoría de seguridad #1033): verificación en dos pasos
-- (TOTP, RFC 6238), obligatoria para los roles que entran en Administración y
-- opcional para el resto. Vive en `credenciales_usuario`, que ya solo toca el
-- camino de sistema (techdebt #1041): la lógica está en
-- lib/auth/segundoFactor.ts.
--
-- - `totp_secreto_cifrado`: el secreto, cifrado con AES-256-GCM y la clave
--   `TOTP_CLAVE_CIFRADO` del servidor (lib/auth/cifradoTotp.ts): con la base
--   sola no se generan códigos. Con `totp_activado_en` NULL es un alta
--   empezada y sin confirmar.
-- - `totp_ultimo_paso`: paso de 30 segundos del último código aceptado; ese
--   y los anteriores ya no valen.
-- - `totp_codigos_recuperacion`: sha256 de los códigos de recuperación de un
--   solo uso que quedan (10 al activarla).
ALTER TABLE "public"."credenciales_usuario"
    ADD COLUMN "totp_secreto_cifrado" "text",
    ADD COLUMN "totp_activado_en" timestamp with time zone,
    ADD COLUMN "totp_ultimo_paso" bigint,
    ADD COLUMN "totp_codigos_recuperacion" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    ADD CONSTRAINT "credenciales_usuario_totp_activado_chk" CHECK ((("totp_activado_en" IS NULL) OR ("totp_secreto_cifrado" IS NOT NULL))),
    ADD CONSTRAINT "credenciales_usuario_totp_ultimo_paso_chk" CHECK (("totp_ultimo_paso" >= 0)),
    ADD CONSTRAINT "credenciales_usuario_totp_codigos_chk" CHECK ((cardinality("totp_codigos_recuperacion") <= 10));

-- Login a medias, pendiente del código (lib/auth/verificacionPendiente.ts):
-- 10 minutos, en una cookie. Lo borra la purga de tokens como al resto.
ALTER TABLE "public"."tokens_credencial"
    DROP CONSTRAINT "tokens_credencial_tipo_check",
    ADD CONSTRAINT "tokens_credencial_tipo_check" CHECK (("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text", 'segundo_factor'::"text"])));

-- Quien gestiona personas ve si una cuenta tiene la verificación activa,
-- para poder quitársela (nunca el secreto ni los códigos).
DROP FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid");

CREATE FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") RETURNS TABLE("tiene_contrasena" boolean, "tiene_google" boolean, "tiene_segundo_factor" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.password_hash is not null, c.google_id is not null, c.totp_activado_en is not null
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
REVOKE ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "app_voleibol";

-- Quitar la verificación de una cuenta que ha perdido el móvil y los
-- códigos de recuperación (Admin › Personas): con el mismo permiso que fijar
-- su contraseña (`fijar_contrasena_usuario`), y auditado. Al volver a
-- entrar, un rol de gestión tendrá que configurarla de nuevo.
CREATE FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") RETURNS boolean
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

  -- Quien gestiona personas en su club; una secretaría no toca las cuentas
  -- de quien tiene un rol de dirección (igual que en `persona_roles`).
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
    RAISE EXCEPTION 'Sin permiso para quitar la verificación en dos pasos de esta cuenta' USING ERRCODE = '42501';
  END IF;

  UPDATE credenciales_usuario
     SET totp_secreto_cifrado = NULL, totp_activado_en = NULL, totp_ultimo_paso = NULL, totp_codigos_recuperacion = '{}'
   WHERE usuario_id = p_usuario_id AND totp_activado_en IS NOT NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  SELECT coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'credenciales_usuario',
         p_usuario_id,
         v_persona_id,
         'UPDATE',
         '{"segundo_factor": true}'::jsonb,
         '{"segundo_factor": false}'::jsonb
    FROM personas p
   WHERE p.id = v_persona_id;
  RETURN true;
END
$$;

ALTER FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid") TO "app_voleibol";

-- Down Migration

DROP FUNCTION "public"."quitar_segundo_factor_usuario"("p_usuario_id" "uuid");

DROP FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid");

CREATE FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") RETURNS TABLE("tiene_contrasena" boolean, "tiene_google" boolean)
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
REVOKE ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."estado_credenciales_usuario"("p_usuario_id" "uuid") TO "app_voleibol";

DELETE FROM "public"."tokens_credencial" WHERE "tipo" = 'segundo_factor';
ALTER TABLE "public"."tokens_credencial"
    DROP CONSTRAINT "tokens_credencial_tipo_check",
    ADD CONSTRAINT "tokens_credencial_tipo_check" CHECK (("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text"])));

ALTER TABLE "public"."credenciales_usuario"
    DROP CONSTRAINT "credenciales_usuario_totp_codigos_chk",
    DROP CONSTRAINT "credenciales_usuario_totp_ultimo_paso_chk",
    DROP CONSTRAINT "credenciales_usuario_totp_activado_chk",
    DROP COLUMN "totp_codigos_recuperacion",
    DROP COLUMN "totp_ultimo_paso",
    DROP COLUMN "totp_activado_en",
    DROP COLUMN "totp_secreto_cifrado";
