-- Up Migration

-- Feature #302 (F-005.4, épica #24): separa el concepto de "familia" (una
-- unidad) del rol de la persona que la compone. Antes, familiares_jugador
-- vinculaba directamente una persona con rol `familia` a sus hijos, así que
-- dos tutores de la misma familia con cuenta propia tenían que vincularse
-- cada uno por su lado al mismo hijo para ver lo mismo. Con familias +
-- familia_tutores, los hijos cuelgan de la unidad familiar, no de un tutor
-- concreto.

CREATE TABLE "public"."familias" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "observaciones" "text",
    "activo" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "familias_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "familias_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT
);

ALTER TABLE "public"."familias" OWNER TO "postgres";

-- Vínculo entre una familia y sus tutores (personas con rol `tutor`). Único
-- parcial sobre (familia_id) WHERE es_contacto_principal: como máximo un
-- contacto principal por familia. Único (familia_id, persona_id): no
-- duplicar el mismo vínculo, mismo criterio que familiares_jugador_una_vez.
CREATE TABLE "public"."familia_tutores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "familia_id" "uuid" NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "es_contacto_principal" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "familia_tutores_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "familia_tutores_familia_id_fkey" FOREIGN KEY ("familia_id") REFERENCES "public"."familias"("id") ON DELETE CASCADE,
    CONSTRAINT "familia_tutores_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE,
    CONSTRAINT "familia_tutores_familia_persona_unico" UNIQUE ("familia_id", "persona_id")
);

ALTER TABLE "public"."familia_tutores" OWNER TO "postgres";

CREATE UNIQUE INDEX "familia_tutores_un_contacto_principal" ON "public"."familia_tutores" USING "btree" ("familia_id") WHERE ("es_contacto_principal");

-- RLS decorativa (igual que familiares_jugador, ver docs/DATABASE.md — la
-- conexión de lib/db/ corre como dueño de las tablas y no está sujeta a
-- policies): lectura para cualquier autenticado, gestión solo para admin.
CREATE POLICY "Lectura para autenticados" ON "public"."familias" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona familias" ON "public"."familias" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
ALTER TABLE "public"."familias" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lectura para autenticados" ON "public"."familia_tutores" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona familia_tutores" ON "public"."familia_tutores" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
ALTER TABLE "public"."familia_tutores" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."familias" TO "anon";
GRANT ALL ON TABLE "public"."familias" TO "authenticated";
GRANT ALL ON TABLE "public"."familias" TO "service_role";

GRANT ALL ON TABLE "public"."familia_tutores" TO "anon";
GRANT ALL ON TABLE "public"."familia_tutores" TO "authenticated";
GRANT ALL ON TABLE "public"."familia_tutores" TO "service_role";

-- persona_roles.rol: renombra el valor 'familia' a 'tutor' (dato existente
-- preservado, a diferencia de familiares_jugador más abajo). El constraint
-- se quita ANTES del UPDATE: si se hiciera al revés, el propio UPDATE que
-- pone 'tutor' violaría el constraint todavía vigente (que solo admite
-- 'familia').
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";

UPDATE "public"."persona_roles" SET "rol" = 'tutor' WHERE "rol" = 'familia';

ALTER TABLE "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'jugador'::"text"])));

-- familiares_jugador: persona_familia_id → familia_id. Sin datos reales en
-- producción todavía (issue #302), así que no hace falta backfill: se
-- vacía la tabla antes de cambiar la FK en vez de intentar reconstruir una
-- familia por cada tutor ya vinculado.
TRUNCATE TABLE "public"."familiares_jugador";

ALTER TABLE ONLY "public"."familiares_jugador" DROP CONSTRAINT "familiares_jugador_persona_familia_id_fkey";
DROP INDEX "public"."idx_familiares_jugador_persona_familia_id";
DROP INDEX "public"."familiares_jugador_una_vez";

ALTER TABLE "public"."familiares_jugador" RENAME COLUMN "persona_familia_id" TO "familia_id";

ALTER TABLE ONLY "public"."familiares_jugador"
    ADD CONSTRAINT "familiares_jugador_familia_id_fkey" FOREIGN KEY ("familia_id") REFERENCES "public"."familias"("id") ON DELETE CASCADE;

CREATE INDEX "idx_familiares_jugador_familia_id" ON "public"."familiares_jugador" USING "btree" ("familia_id");
CREATE UNIQUE INDEX "familiares_jugador_una_vez" ON "public"."familiares_jugador" USING "btree" ("familia_id", "persona_jugador_id");

-- Down Migration

-- familiares_jugador: revertir a persona_familia_id → personas. Los datos
-- vaciados por el TRUNCATE de la Up Migration no se pueden recuperar.
DROP INDEX "public"."idx_familiares_jugador_familia_id";
DROP INDEX "public"."familiares_jugador_una_vez";
ALTER TABLE ONLY "public"."familiares_jugador" DROP CONSTRAINT "familiares_jugador_familia_id_fkey";

ALTER TABLE "public"."familiares_jugador" RENAME COLUMN "familia_id" TO "persona_familia_id";

ALTER TABLE ONLY "public"."familiares_jugador"
    ADD CONSTRAINT "familiares_jugador_persona_familia_id_fkey" FOREIGN KEY ("persona_familia_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;

CREATE INDEX "idx_familiares_jugador_persona_familia_id" ON "public"."familiares_jugador" USING "btree" ("persona_familia_id");
CREATE UNIQUE INDEX "familiares_jugador_una_vez" ON "public"."familiares_jugador" USING "btree" ("persona_familia_id", "persona_jugador_id");

-- persona_roles: revertir el rol tutor a familia (mismo motivo de orden que
-- en la Up Migration: quitar el constraint antes del UPDATE).
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";

UPDATE "public"."persona_roles" SET "rol" = 'familia' WHERE "rol" = 'tutor';

ALTER TABLE "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'familia'::"text", 'jugador'::"text"])));

-- familia_tutores / familias
DROP POLICY "Lectura para autenticados" ON "public"."familia_tutores";
DROP POLICY "Solo admin gestiona familia_tutores" ON "public"."familia_tutores";
DROP TABLE "public"."familia_tutores";

DROP POLICY "Lectura para autenticados" ON "public"."familias";
DROP POLICY "Solo admin gestiona familias" ON "public"."familias";
DROP TABLE "public"."familias";
