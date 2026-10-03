-- Up Migration

-- Feature #584 (épica #572 · Compliance RGPD): auditoría de datos personales.
--
-- Cada alta, cambio o borrado en las tablas de datos personales deja una
-- fila en `auditoria_datos_personales` (quién, qué tabla y registro, qué
-- operación, cuándo, valores anterior y nuevo), escrita por triggers. Además,
-- cada vez que alguien ve el DNI completo (modal de edición de Admin ›
-- Personas) se registra una fila `VER_DNI` con registrar_lectura_dni().
--
-- Criterios:
-- - DNI siempre enmascarado (enmascarar_dni(), igual que lib/dni.ts);
--   `password_hash` nunca se guarda, solo '[oculto]'.
-- - `usuarios.ultimo_login_en` se ignora: cada login no deja rastro aquí. Un
--   UPDATE sin cambios reales tampoco.
-- - UPDATE: solo las columnas que cambian. INSERT/DELETE: la fila completa.
-- - `aceptaciones_textos_legales` no se audita: ya es un registro inmutable
--   de solo inserción.
-- - Sin claves foráneas: la auditoría sobrevive a la persona, al usuario y
--   al club que referencia (conservación de 3 años, compliance/09).
--
-- Inmutable: la app (`app_voleibol`) solo tiene SELECT, y solo el admin de
-- su club ve filas. Solo escriben las funciones SECURITY DEFINER de abajo.

CREATE TABLE "public"."auditoria_datos_personales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" NOT NULL,
    "usuario_id" "uuid",
    "contexto" "text" NOT NULL,
    "tabla" "text" NOT NULL,
    "registro_id" "uuid" NOT NULL,
    "persona_id" "uuid",
    "operacion" "text" NOT NULL,
    "valores_anteriores" "jsonb",
    "valores_nuevos" "jsonb",
    "creado_en" timestamp with time zone DEFAULT "clock_timestamp"() NOT NULL,
    CONSTRAINT "auditoria_datos_personales_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auditoria_datos_personales_contexto_chk" CHECK ("contexto" = ANY (ARRAY['usuario', 'sistema', 'directo'])),
    CONSTRAINT "auditoria_datos_personales_operacion_chk" CHECK ("operacion" = ANY (ARRAY['INSERT', 'UPDATE', 'DELETE', 'VER_DNI']))
);

ALTER TABLE "public"."auditoria_datos_personales" OWNER TO "postgres";

CREATE INDEX "auditoria_datos_personales_persona_idx" ON "public"."auditoria_datos_personales" ("persona_id", "creado_en");
CREATE INDEX "auditoria_datos_personales_club_idx" ON "public"."auditoria_datos_personales" ("club_id", "creado_en");

ALTER TABLE "public"."auditoria_datos_personales" ENABLE ROW LEVEL SECURITY;

-- Los privilegios por defecto de la #583 dan a la app escritura en toda
-- tabla nueva: aquí se le quita. anon/authenticated, nada.
REVOKE ALL ON TABLE "public"."auditoria_datos_personales" FROM "anon", "authenticated", "app_voleibol";
GRANT SELECT ON TABLE "public"."auditoria_datos_personales" TO "app_voleibol";

CREATE POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales" FOR SELECT TO "app_voleibol"
    USING ("club_id" = "public"."app_club_id"() AND "public"."es_admin"());

-- Mismo criterio que enmascararDni() (lib/dni.ts): 4 últimos caracteres a
-- la vista, el resto con '•'.
CREATE FUNCTION "public"."enmascarar_dni"(p_dni text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select case
    when nullif(btrim(p_dni), '') is null then null
    when length(btrim(p_dni)) <= 4 then repeat('•', length(btrim(p_dni)))
    else repeat('•', length(btrim(p_dni)) - 4) || right(btrim(p_dni), 4)
  end
$$;

ALTER FUNCTION "public"."enmascarar_dni"(text) OWNER TO "postgres";

-- Oculta lo que nunca debe guardarse en claro. jsonb_set con NULL anula el
-- objeto entero: de ahí el coalesce a 'null'::jsonb.
CREATE FUNCTION "public"."auditoria_ocultar_valores"(p_valores jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  IF p_valores IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_valores ? 'dni' THEN
    p_valores := jsonb_set(p_valores, '{dni}', coalesce(to_jsonb(enmascarar_dni(p_valores->>'dni')), 'null'::jsonb));
  END IF;
  IF p_valores ? 'password_hash' AND p_valores->>'password_hash' IS NOT NULL THEN
    p_valores := jsonb_set(p_valores, '{password_hash}', '"[oculto]"'::jsonb);
  END IF;
  RETURN p_valores;
END
$$;

ALTER FUNCTION "public"."auditoria_ocultar_valores"(jsonb) OWNER TO "postgres";

-- Contexto de quien escribe (lib/db/conTransaccion.ts): un usuario con
-- sesión, un proceso de sistema, o una conexión directa como dueño
-- (migraciones, scripts, siembra de los tests).
CREATE FUNCTION "public"."auditoria_contexto_actual"() RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select case
    when app_current_user_id() is not null then 'usuario'
    when app_es_sistema() then 'sistema'
    else 'directo'
  end
$$;

ALTER FUNCTION "public"."auditoria_contexto_actual"() OWNER TO "postgres";

CREATE FUNCTION "public"."auditar_datos_personales"() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_anterior jsonb;
  v_nuevo jsonb;
  v_fila jsonb;
  v_clave text;
  v_persona_id uuid;
  v_familia_id uuid;
  v_club_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_anterior := to_jsonb(OLD) - 'ultimo_login_en';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_nuevo := to_jsonb(NEW) - 'ultimo_login_en';
  END IF;
  v_fila := coalesce(v_nuevo, v_anterior);

  IF TG_OP = 'UPDATE' THEN
    FOR v_clave IN SELECT jsonb_object_keys(v_nuevo) LOOP
      IF v_anterior->v_clave IS NOT DISTINCT FROM v_nuevo->v_clave THEN
        v_anterior := v_anterior - v_clave;
        v_nuevo := v_nuevo - v_clave;
      END IF;
    END LOOP;
    IF v_nuevo = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'personas' THEN
      v_persona_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'persona_roles' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familias' THEN
      v_familia_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familia_tutores' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    WHEN 'familiares_deportista' THEN
      v_persona_id := (v_fila->>'persona_deportista_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    ELSE
      -- usuarios, datos_federativos_persona
      v_persona_id := (v_fila->>'persona_id')::uuid;
  END CASE;

  IF v_club_id IS NULL AND v_familia_id IS NOT NULL THEN
    SELECT f.club_id INTO v_club_id FROM familias f WHERE f.id = v_familia_id;
  END IF;
  IF v_club_id IS NULL AND v_persona_id IS NOT NULL THEN
    SELECT p.club_id INTO v_club_id FROM personas p WHERE p.id = v_persona_id;
  END IF;
  -- En un borrado en cascada la persona o la familia ya no existe.
  v_club_id := coalesce(v_club_id, app_club_id(), club_unico_id());

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  VALUES (
    v_club_id,
    app_current_user_id(),
    auditoria_contexto_actual(),
    TG_TABLE_NAME,
    coalesce(v_fila->>'id', v_fila->>'persona_id')::uuid,
    v_persona_id,
    TG_OP,
    auditoria_ocultar_valores(v_anterior),
    auditoria_ocultar_valores(v_nuevo)
  );
  RETURN NULL;
END
$$;

ALTER FUNCTION "public"."auditar_datos_personales"() OWNER TO "postgres";

CREATE TRIGGER "auditar_personas" AFTER INSERT OR UPDATE OR DELETE ON "public"."personas"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_usuarios" AFTER INSERT OR UPDATE OR DELETE ON "public"."usuarios"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_persona_roles" AFTER INSERT OR UPDATE OR DELETE ON "public"."persona_roles"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_datos_federativos_persona" AFTER INSERT OR UPDATE OR DELETE ON "public"."datos_federativos_persona"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_familias" AFTER INSERT OR UPDATE OR DELETE ON "public"."familias"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_familia_tutores" AFTER INSERT OR UPDATE OR DELETE ON "public"."familia_tutores"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();
CREATE TRIGGER "auditar_familiares_deportista" AFTER INSERT OR UPDATE OR DELETE ON "public"."familiares_deportista"
    FOR EACH ROW EXECUTE FUNCTION "public"."auditar_datos_personales"();

-- Lectura del DNI completo: la llama obtenerDniPersona()
-- (app/admin/personas/actions.ts) en su misma transacción, después de
-- comprobar el permiso y solo si hay DNI. El valor visto no se guarda.
CREATE FUNCTION "public"."registrar_lectura_dni"(p_persona_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  insert into auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  select coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'datos_federativos_persona',
         p_persona_id,
         p_persona_id,
         'VER_DNI'
    from (select p_persona_id as id) x
    left join personas p on p.id = x.id
$$;

ALTER FUNCTION "public"."registrar_lectura_dni"(uuid) OWNER TO "postgres";

-- Mismo criterio que el resto de funciones internas (issue #308 y
-- GRANT EXECUTE por defecto de Supabase): nada para PUBLIC/anon/authenticated.
REVOKE ALL ON FUNCTION "public"."enmascarar_dni"(text) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."auditoria_ocultar_valores"(jsonb) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."auditoria_contexto_actual"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."auditar_datos_personales"() FROM PUBLIC, "anon", "authenticated", "app_voleibol";
REVOKE ALL ON FUNCTION "public"."registrar_lectura_dni"(uuid) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."enmascarar_dni"(text) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."auditoria_ocultar_valores"(jsonb) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."auditoria_contexto_actual"() TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."registrar_lectura_dni"(uuid) TO "app_voleibol", "service_role";

-- Down Migration

DROP FUNCTION "public"."registrar_lectura_dni"(uuid);
DROP TRIGGER "auditar_familiares_deportista" ON "public"."familiares_deportista";
DROP TRIGGER "auditar_familia_tutores" ON "public"."familia_tutores";
DROP TRIGGER "auditar_familias" ON "public"."familias";
DROP TRIGGER "auditar_datos_federativos_persona" ON "public"."datos_federativos_persona";
DROP TRIGGER "auditar_persona_roles" ON "public"."persona_roles";
DROP TRIGGER "auditar_usuarios" ON "public"."usuarios";
DROP TRIGGER "auditar_personas" ON "public"."personas";
DROP FUNCTION "public"."auditar_datos_personales"();
DROP FUNCTION "public"."auditoria_contexto_actual"();
DROP FUNCTION "public"."auditoria_ocultar_valores"(jsonb);
DROP FUNCTION "public"."enmascarar_dni"(text);
DROP TABLE "public"."auditoria_datos_personales";
