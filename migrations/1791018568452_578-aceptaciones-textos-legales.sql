-- Up Migration

-- Feature #578 (épica #572, Compliance RGPD): evidencia de que cada usuario
-- ha recibido la información de privacidad (responsabilidad proactiva, art.
-- 5.2 RGPD) — quién, cuándo, desde qué IP/user agent y qué versión exacta
-- del texto (`textos_legales.id`, inmutable desde la #577).
--
-- Es un ACUSE de información, no un consentimiento: la base legal de la
-- gestión deportiva es la relación con el club. `tipo` deja la puerta
-- abierta a consentimientos opcionales futuros (hoy no hay ninguno).
--
-- Un tutor acusa también en nombre de cada hijo menor de 14 vinculado a su
-- familia: una fila más por hijo con `en_nombre_de_persona_id` (NULL = el
-- propio usuario). Quién está pendiente lo calcula lib/acuseTextosLegales.ts.
--
-- Filas de evidencia: no se modifican (trigger). Sí se pueden borrar — la
-- purga por plazo de conservación (#585, compliance/09) y la limpieza de
-- los tests lo necesitan —, y por eso las FK a usuarios/personas son
-- CASCADE: la app nunca borra usuarios ni personas (la supresión de #585
-- anonimiza, no borra la fila). La FK al texto es RESTRICT, aunque el texto
-- ya es inmutable.
--
-- `club_id` con el mismo patrón DEFAULT club_unico_id() que textos_legales.
-- Sin consumidor por PostgREST: RLS activo y deny-all.

CREATE TABLE "public"."aceptaciones_textos_legales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "texto_legal_id" "uuid" NOT NULL,
    "tipo" "text" DEFAULT 'acuse_informacion'::"text" NOT NULL,
    "en_nombre_de_persona_id" "uuid",
    "aceptado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ip" "text",
    "user_agent" "text",
    CONSTRAINT "aceptaciones_textos_legales_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "aceptaciones_textos_legales_tipo_check" CHECK (("tipo" = ANY (ARRAY['acuse_informacion'::"text"])))
);

ALTER TABLE "public"."aceptaciones_textos_legales" OWNER TO "postgres";

ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_texto_legal_id_fkey" FOREIGN KEY ("texto_legal_id") REFERENCES "public"."textos_legales"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."aceptaciones_textos_legales"
    ADD CONSTRAINT "aceptaciones_textos_legales_en_nombre_de_persona_id_fkey" FOREIGN KEY ("en_nombre_de_persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;

-- Un único acuse por usuario, versión, tipo y persona cubierta (NULL = él
-- mismo, de ahí el coalesce: un UNIQUE normal trata cada NULL como distinto).
CREATE UNIQUE INDEX "aceptaciones_textos_legales_unico"
    ON "public"."aceptaciones_textos_legales" USING "btree"
    ("usuario_id", "texto_legal_id", "tipo", COALESCE("en_nombre_de_persona_id", '00000000-0000-0000-0000-000000000000'::"uuid"));

CREATE OR REPLACE FUNCTION "public"."aceptaciones_textos_legales_inmutable"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  raise exception 'aceptaciones_textos_legales es inmutable: un acuse registrado no se modifica';
end;
$$;

ALTER FUNCTION "public"."aceptaciones_textos_legales_inmutable"() OWNER TO "postgres";

CREATE TRIGGER "aceptaciones_textos_legales_inmutable"
  BEFORE UPDATE ON "public"."aceptaciones_textos_legales"
  FOR EACH ROW EXECUTE FUNCTION "public"."aceptaciones_textos_legales_inmutable"();

REVOKE ALL ON FUNCTION "public"."aceptaciones_textos_legales_inmutable"() FROM PUBLIC, "anon", "authenticated";

ALTER TABLE "public"."aceptaciones_textos_legales" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."aceptaciones_textos_legales"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."aceptaciones_textos_legales";
DROP TABLE "public"."aceptaciones_textos_legales";
DROP FUNCTION "public"."aceptaciones_textos_legales_inmutable"();
