-- Up Migration

-- Feature #582 (épica #572 · Compliance RGPD): los datos federativos salen
-- de `personas` a una tabla propia 1:1, para poder aplicar permisos y RLS
-- por categoría de dato. Hoy solo el DNI; las licencias (número y estado)
-- se añadirán aquí cuando exista ese módulo. La fecha de nacimiento se
-- queda en `personas`: de ella se derivan la categoría y la edad.
--
-- Sin fila = sin datos federativos (la app hace upsert al editar). FK
-- CASCADE: la fila no tiene sentido sin su persona.

CREATE TABLE "public"."datos_federativos_persona" (
    "persona_id" "uuid" NOT NULL,
    "dni" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "datos_federativos_persona_pkey" PRIMARY KEY ("persona_id")
);

ALTER TABLE "public"."datos_federativos_persona" OWNER TO "postgres";

ALTER TABLE ONLY "public"."datos_federativos_persona"
    ADD CONSTRAINT "datos_federativos_persona_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;

INSERT INTO "public"."datos_federativos_persona" ("persona_id", "dni")
SELECT "id", "dni" FROM "public"."personas" WHERE "dni" IS NOT NULL;

ALTER TABLE "public"."personas" DROP COLUMN "dni";

-- Mismas reglas que `personas` (feature #581). Hoy no se aplican (la app
-- conecta como dueña de las tablas, techdebt #583).
ALTER TABLE "public"."datos_federativos_persona" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin o secretaria gestiona datos_federativos_persona" ON "public"."datos_federativos_persona"
    USING ("public"."puede_gestionar_personas"()) WITH CHECK ("public"."puede_gestionar_personas"());

CREATE POLICY "Ver los propios datos federativos o todos si gestiona personas" ON "public"."datos_federativos_persona" FOR SELECT
    USING (("public"."puede_gestionar_personas"() OR (EXISTS ( SELECT 1
   FROM "public"."usuarios"
  WHERE (("usuarios"."persona_id" = "datos_federativos_persona"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"()))))));

-- Down Migration

ALTER TABLE "public"."personas" ADD COLUMN "dni" "text";

UPDATE "public"."personas" p
   SET "dni" = d."dni"
  FROM "public"."datos_federativos_persona" d
 WHERE d."persona_id" = p."id";

DROP POLICY "Ver los propios datos federativos o todos si gestiona personas" ON "public"."datos_federativos_persona";
DROP POLICY "Admin o secretaria gestiona datos_federativos_persona" ON "public"."datos_federativos_persona";
DROP TABLE "public"."datos_federativos_persona";
