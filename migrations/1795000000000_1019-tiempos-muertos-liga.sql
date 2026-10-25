-- Up Migration

-- Feature #1019: tiempos muertos de los partidos de liga.
--
-- 1. Cada edición fija cuántos tiempos muertos puede pedir un equipo en un set
--    (2 por defecto, de 0 a 5). Las ediciones existentes quedan con 2.
ALTER TABLE "public"."liga_ediciones"
    ADD COLUMN "tiempos_muertos_set" integer DEFAULT 2 NOT NULL,
    ADD CONSTRAINT "liga_ediciones_tiempos_muertos_set_check" CHECK ((("tiempos_muertos_set" >= 0) AND ("tiempos_muertos_set" <= 5)));

-- 2. Los tiempos muertos que pide cada equipo, por set, con su hora (la pone
--    el servidor). Forma parte del acta del partido: solo el equipo que lo
--    pide, ninguna persona (ni quién lo pide ni el árbitro que lo marca), así
--    que el acta de la web pública los muestra igual. Uno marcado por error se
--    borra (no queda en el acta). Sin `club_id`: sus políticas no lo necesitan.
--    Misma RLS que `liga_partidos_puntos`.
CREATE TABLE "public"."liga_partidos_tiempos_muertos" (
    "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "set_numero" smallint NOT NULL,
    "equipo" "text" NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_tiempos_muertos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_partidos_tiempos_muertos_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_partidos_tiempos_muertos_set_numero_check" CHECK ((("set_numero" >= 1) AND ("set_numero" <= 5))),
    CONSTRAINT "liga_partidos_tiempos_muertos_equipo_check" CHECK (("equipo" = ANY (ARRAY['local'::"text", 'visitante'::"text"])))
);

CREATE INDEX "idx_liga_partidos_tiempos_muertos_partido_set" ON "public"."liga_partidos_tiempos_muertos" USING "btree" ("partido_id", "set_numero", "id");

ALTER TABLE "public"."liga_partidos_tiempos_muertos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_tiempos_muertos" TO "app_voleibol"
    USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_tiempos_muertos"."partido_id") AS "arbitra_partido_liga")))
    WITH CHECK ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_gestionar_deportivo"() AS "puede_gestionar_deportivo") OR ( SELECT "public"."arbitra_partido_liga"("liga_partidos_tiempos_muertos"."partido_id") AS "arbitra_partido_liga")));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_tiempos_muertos" FOR SELECT TO "app_voleibol"
    USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR (( SELECT "public"."app_club_id"() AS "app_club_id") IS NOT NULL)));
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_tiempos_muertos" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_partidos_tiempos_muertos" FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON SEQUENCE "public"."liga_partidos_tiempos_muertos_id_seq" FROM PUBLIC, "anon", "authenticated";

-- Down Migration

DROP TABLE "public"."liga_partidos_tiempos_muertos";
ALTER TABLE "public"."liga_ediciones" DROP COLUMN "tiempos_muertos_set";
