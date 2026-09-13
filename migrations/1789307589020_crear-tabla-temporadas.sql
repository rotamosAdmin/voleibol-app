-- Up Migration

-- Feature #248 (Fase 1 del análisis funcional #239): introduce el concepto
-- de Temporada como contexto que agrupa a los equipos de un curso deportivo
-- concreto (p. ej. "2026/2027") — un equipo con el mismo nombre en dos
-- temporadas distintas es un equipo distinto (jugadoras, entrenador...), no
-- el mismo arrastrado. fecha_inicio/fecha_fin son orientativas (1 de
-- septiembre a 30 de junio), no gobiernan nada por sí solas: la gestión real
-- se solapa (los equipos de la temporada siguiente empiezan a crearse antes
-- de que la anterior llegue estrictamente a fecha_fin), así que no hay
-- ningún CHECK que impida el solape entre temporadas de un mismo club.
--
-- Esta migración deja la tabla creada y sembrada con la temporada actual;
-- no añade todavía equipos.temporada_id (issue siguiente de esta misma
-- fase), así que no migra datos existentes.
CREATE TABLE "public"."temporadas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "fecha_inicio" "date" NOT NULL,
    "fecha_fin" "date" NOT NULL,
    "activa" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "temporadas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "temporadas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT
);

ALTER TABLE "public"."temporadas" OWNER TO "postgres";

CREATE INDEX "idx_temporadas_club_id" ON "public"."temporadas" ("club_id");

-- Solo una temporada activa por club: índice único parcial, no un CHECK,
-- porque la restricción es "a lo sumo una fila con activa=true por club_id",
-- no una propiedad de una sola fila.
CREATE UNIQUE INDEX "temporadas_una_activa_por_club" ON "public"."temporadas" ("club_id") WHERE ("activa" = true);

-- Temporada actual sembrada en la propia migración, para que ningún equipo
-- quede nunca sin temporada asignada desde el primer momento en que
-- equipos.temporada_id exista.
INSERT INTO "public"."temporadas" ("nombre", "fecha_inicio", "fecha_fin")
VALUES ('2026/2027', '2026-09-01', '2027-06-30');

-- RLS decorativa (igual que el resto de tablas, lib/db/ es quien manda de
-- verdad hoy — ver docs/DATABASE.md): lectura para cualquier autenticado,
-- gestión solo para admin.
CREATE POLICY "Lectura para autenticados" ON "public"."temporadas" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona temporadas" ON "public"."temporadas" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

ALTER TABLE "public"."temporadas" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."temporadas" TO "anon";
GRANT ALL ON TABLE "public"."temporadas" TO "authenticated";
GRANT ALL ON TABLE "public"."temporadas" TO "service_role";

-- Down Migration

DROP POLICY "Lectura para autenticados" ON "public"."temporadas";
DROP POLICY "Solo admin gestiona temporadas" ON "public"."temporadas";

DROP TABLE "public"."temporadas";
