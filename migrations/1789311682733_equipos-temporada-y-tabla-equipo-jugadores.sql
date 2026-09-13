-- Up Migration

-- Feature #249 (Fase 1 del análisis funcional #239): vincula equipos a la
-- temporada y modela la pertenencia de un jugador (persona con rol
-- `jugador`, introducido en #247) a un equipo, con histórico de alta/baja.
-- Los entrenadores no se tocan aquí (decisión explícita del issue): siguen
-- en equipos.entrenador_principal_id/entrenador_secundario_id, con su
-- propio sistema de reasignación temporal.
--
-- La creación de personas con rol `jugador` (alta con cuenta propia por
-- invitación) es el alcance de la issue #250, posterior a esta. Esta
-- migración no siembra ninguna: la tabla queda vacía hasta que #250 aporte
-- jugadores reales.

-- Temporada activa del club único (patrón DEFAULT vía función, igual que
-- club_unico_id() en techdebt #240): da valor por defecto a
-- equipos.temporada_id sin tener que tocar cada INSERT existente.
CREATE OR REPLACE FUNCTION "public"."temporada_activa_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id from temporadas where activa = true limit 1
$$;

ALTER FUNCTION "public"."temporada_activa_id"() OWNER TO "postgres";

ALTER TABLE "public"."equipos" ADD COLUMN "temporada_id" "uuid" DEFAULT "public"."temporada_activa_id"();

-- Backfill: todos los equipos existentes quedan en la temporada activa
-- sembrada por #248 ("2026/2027") antes de fijar el NOT NULL, para no dejar
-- ningún hueco sobre datos reales ya en uso.
UPDATE "public"."equipos" SET "temporada_id" = "public"."temporada_activa_id"() WHERE "temporada_id" IS NULL;

ALTER TABLE "public"."equipos" ALTER COLUMN "temporada_id" SET NOT NULL;

ALTER TABLE "public"."equipos"
    ADD CONSTRAINT "equipos_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_equipos_temporada_id" ON "public"."equipos" ("temporada_id");

-- Pertenencia de un jugador a un equipo, con histórico: fecha_baja nula =
-- pertenencia activa. Un jugador puede acumular varias filas (equipos y/o
-- temporadas distintas) sin perder el histórico, y puede tener altas
-- activas en más de un equipo a la vez (issue #249, nota de contexto:
-- convocatorias puntuales de categoría superior) — por eso la unicidad de
-- "alta activa" es por (persona, equipo), no por persona sola.
CREATE TABLE "public"."equipo_jugadores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "fecha_alta" "date" DEFAULT CURRENT_DATE NOT NULL,
    "fecha_baja" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "equipo_jugadores_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "equipo_jugadores_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE,
    CONSTRAINT "equipo_jugadores_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT,
    CONSTRAINT "equipo_jugadores_fechas_check" CHECK (("fecha_baja" IS NULL) OR ("fecha_baja" >= "fecha_alta"))
);

ALTER TABLE "public"."equipo_jugadores" OWNER TO "postgres";

CREATE INDEX "idx_equipo_jugadores_equipo_id" ON "public"."equipo_jugadores" ("equipo_id");
CREATE INDEX "idx_equipo_jugadores_persona_id" ON "public"."equipo_jugadores" ("persona_id");

-- Un jugador no puede tener dos altas activas simultáneas en el mismo
-- equipo (índice único parcial, mismo patrón que
-- temporadas_una_activa_por_club): sí puede volver a un equipo del que ya
-- causó baja (una fila histórica con fecha_baja no bloquea una fila nueva).
CREATE UNIQUE INDEX "equipo_jugadores_una_alta_activa" ON "public"."equipo_jugadores" ("persona_id", "equipo_id") WHERE ("fecha_baja" IS NULL);

-- RLS decorativa (igual que el resto de tablas, lib/db/ es quien manda de
-- verdad hoy — ver docs/DATABASE.md): lectura para cualquier autenticado,
-- gestión solo para admin.
CREATE POLICY "Lectura para autenticados" ON "public"."equipo_jugadores" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona equipo_jugadores" ON "public"."equipo_jugadores" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

ALTER TABLE "public"."equipo_jugadores" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."equipo_jugadores" TO "anon";
GRANT ALL ON TABLE "public"."equipo_jugadores" TO "authenticated";
GRANT ALL ON TABLE "public"."equipo_jugadores" TO "service_role";

GRANT ALL ON FUNCTION "public"."temporada_activa_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."temporada_activa_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."temporada_activa_id"() TO "service_role";

-- Down Migration

DROP POLICY "Lectura para autenticados" ON "public"."equipo_jugadores";
DROP POLICY "Solo admin gestiona equipo_jugadores" ON "public"."equipo_jugadores";

DROP TABLE "public"."equipo_jugadores";

ALTER TABLE "public"."equipos" DROP CONSTRAINT "equipos_temporada_id_fkey";
DROP INDEX "public"."idx_equipos_temporada_id";
ALTER TABLE "public"."equipos" DROP COLUMN "temporada_id";

DROP FUNCTION "public"."temporada_activa_id"();
