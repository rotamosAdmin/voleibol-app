-- Up Migration

-- Feature #875 (épica #871): asignaciones de árbitros. Un árbitro (persona con
-- el rol `arbitro`) arbitra una edición de liga completa, una jornada o
-- partidos concretos; ve y anota solo lo que cubre alguna asignación. Como el
-- resto de tablas de la liga, solo la toca la app (servidor), nunca
-- PostgREST; quién escribe lo decide `gestionarDeportivo` en las Server
-- Actions (app/admin/ligas/arbitrosActions.ts).
--
-- Nivel de una asignación:
--   * edición: `jornada_id` y `partido_id` a NULL (cubre también las jornadas
--     y partidos que se creen después);
--   * jornada: `jornada_id` informado;
--   * partido: `partido_id` informado.
-- `edicion_id` va siempre: las FK compuestas garantizan que jornada y partido
-- son de esa edición, y borrar la edición, la jornada o el partido borra sus
-- asignaciones.

-- La FK compuesta de las asignaciones a un partido necesita este índice único.
ALTER TABLE "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_id_edicion_key" UNIQUE ("id", "edicion_id");

CREATE TABLE "public"."liga_arbitros_asignaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "jornada_id" "uuid",
    "partido_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_arbitros_asignaciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_arbitros_asignaciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_arbitros_asignaciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_arbitros_asignaciones_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_arbitros_asignaciones_jornada_edicion_fkey" FOREIGN KEY ("jornada_id", "edicion_id") REFERENCES "public"."liga_jornadas"("id", "edicion_id") ON DELETE CASCADE,
    CONSTRAINT "liga_arbitros_asignaciones_partido_edicion_fkey" FOREIGN KEY ("partido_id", "edicion_id") REFERENCES "public"."liga_partidos"("id", "edicion_id") ON DELETE CASCADE,
    CONSTRAINT "liga_arbitros_asignaciones_un_nivel_check" CHECK (("jornada_id" IS NULL) OR ("partido_id" IS NULL))
);

-- Una asignación por persona y objetivo.
CREATE UNIQUE INDEX "liga_arbitros_asignaciones_edicion_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "edicion_id") WHERE ("jornada_id" IS NULL AND "partido_id" IS NULL);
CREATE UNIQUE INDEX "liga_arbitros_asignaciones_jornada_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "jornada_id") WHERE ("jornada_id" IS NOT NULL);
CREATE UNIQUE INDEX "liga_arbitros_asignaciones_partido_key" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id", "partido_id") WHERE ("partido_id" IS NOT NULL);
CREATE INDEX "idx_liga_arbitros_asignaciones_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("edicion_id");
CREATE INDEX "idx_liga_arbitros_asignaciones_jornada_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("jornada_id") WHERE ("jornada_id" IS NOT NULL);
CREATE INDEX "idx_liga_arbitros_asignaciones_partido_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("partido_id") WHERE ("partido_id" IS NOT NULL);

ALTER TABLE "public"."liga_arbitros_asignaciones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_arbitros_asignaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_arbitros_asignaciones" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_arbitros_asignaciones" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_arbitros_asignaciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_arbitros_asignaciones" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_arbitros_asignaciones";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT "liga_partidos_id_edicion_key";
