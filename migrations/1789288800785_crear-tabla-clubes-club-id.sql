-- Up Migration

-- Techdebt #240 (Fase 0 del análisis funcional #239): introduce Club como
-- entidad raíz del modelo de datos. No es multi-tenant real todavía — sigue
-- existiendo un único club, sembrado en esta misma migración — y no cambia
-- ningún comportamiento visible de la aplicación.
--
-- Techdebt #784: el club sembrado es genérico ("Club nuevo"), no el club
-- piloto. Cada club es una base de datos propia (instalación monoclub), así
-- que lo que siembra esta migración es lo que ve cualquier club nuevo; sus
-- datos los pone después la instalación. La fila tiene que existir: las
-- migraciones posteriores siembran con DEFAULT club_unico_id(). Las bases ya
-- migradas (Producción del piloto, local) conservan su fila.
-- El resto de tablas (canchas, horarios_planificados, sesiones, partidos,
-- incidencias, historiales) heredan el club transitivamente a través de
-- perfiles/equipos/pabellones, sin duplicar la FK.
CREATE TABLE "public"."clubes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "escudo_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "clubes_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."clubes" OWNER TO "postgres";

INSERT INTO "public"."clubes" ("nombre") VALUES ('Club nuevo');

-- Mientras solo exista un club, cualquier INSERT en perfiles/equipos/
-- pabellones que no indique club_id lo recibe automáticamente de aquí —
-- evita tener que tocar cada seed/test que inserta directamente en estas
-- tablas (decenas de sitios). El día que haya más de un club, los puntos de
-- escritura reales de la app (ya explícitos) dejarán de depender de esta
-- función, que en ese momento se revisará o retirará.
CREATE FUNCTION "public"."club_unico_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id from clubes limit 1
$$;

ALTER FUNCTION "public"."club_unico_id"() OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."club_unico_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."club_unico_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."club_unico_id"() TO "service_role";

-- ADD COLUMN ... DEFAULT club_unico_id() reescribe la tabla y evalúa el
-- default sobre cada fila existente, así que las filas ya presentes
-- (perfiles/equipos/pabellones sembrados antes de esta migración) quedan
-- con club_id relleno en el mismo paso — no hace falta un UPDATE de backfill
-- aparte.
ALTER TABLE "public"."perfiles" ADD COLUMN "club_id" "uuid" NOT NULL DEFAULT "public"."club_unico_id"();
ALTER TABLE "public"."equipos" ADD COLUMN "club_id" "uuid" NOT NULL DEFAULT "public"."club_unico_id"();
ALTER TABLE "public"."pabellones" ADD COLUMN "club_id" "uuid" NOT NULL DEFAULT "public"."club_unico_id"();

ALTER TABLE "public"."perfiles"
    ADD CONSTRAINT "perfiles_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."equipos"
    ADD CONSTRAINT "equipos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."pabellones"
    ADD CONSTRAINT "pabellones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_perfiles_club_id" ON "public"."perfiles" ("club_id");
CREATE INDEX "idx_equipos_club_id" ON "public"."equipos" ("club_id");
CREATE INDEX "idx_pabellones_club_id" ON "public"."pabellones" ("club_id");

-- RLS decorativa (igual que en el resto de tablas, lib/db/ es quien manda
-- de verdad hoy — ver docs/DATABASE.md): lectura para cualquier autenticado,
-- gestión solo para admin.
CREATE POLICY "Lectura para autenticados" ON "public"."clubes" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona clubes" ON "public"."clubes" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

ALTER TABLE "public"."clubes" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."clubes" TO "anon";
GRANT ALL ON TABLE "public"."clubes" TO "authenticated";
GRANT ALL ON TABLE "public"."clubes" TO "service_role";

-- Down Migration

DROP POLICY "Lectura para autenticados" ON "public"."clubes";
DROP POLICY "Solo admin gestiona clubes" ON "public"."clubes";

DROP INDEX "public"."idx_perfiles_club_id";
DROP INDEX "public"."idx_equipos_club_id";
DROP INDEX "public"."idx_pabellones_club_id";

ALTER TABLE "public"."perfiles" DROP CONSTRAINT "perfiles_club_id_fkey";
ALTER TABLE "public"."equipos" DROP CONSTRAINT "equipos_club_id_fkey";
ALTER TABLE "public"."pabellones" DROP CONSTRAINT "pabellones_club_id_fkey";

ALTER TABLE "public"."perfiles" DROP COLUMN "club_id";
ALTER TABLE "public"."equipos" DROP COLUMN "club_id";
ALTER TABLE "public"."pabellones" DROP COLUMN "club_id";

DROP FUNCTION "public"."club_unico_id"();

DROP TABLE "public"."clubes";
