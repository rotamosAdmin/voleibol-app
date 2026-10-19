-- Up Migration

-- Feature #876 (épica #871): flujo del partido del árbitro y acta. El acta de
-- un partido de liga guarda quién lo arbitró (quien pulsa «Iniciar partido» y,
-- si es otra persona, quien lo finaliza), la hora de inicio y fin del partido
-- y de cada set, y las correcciones posteriores a la finalización. Las horas
-- las pone el servidor (`now()`), nunca el cliente.

ALTER TABLE "public"."liga_partidos"
    ADD COLUMN "inicio_en" timestamp with time zone,
    ADD COLUMN "fin_en" timestamp with time zone,
    ADD COLUMN "arbitro_inicia_id" "uuid",
    ADD COLUMN "arbitro_finaliza_id" "uuid",
    ADD COLUMN "set1_inicio_en" timestamp with time zone,
    ADD COLUMN "set1_fin_en" timestamp with time zone,
    ADD COLUMN "set2_inicio_en" timestamp with time zone,
    ADD COLUMN "set2_fin_en" timestamp with time zone,
    ADD COLUMN "set3_inicio_en" timestamp with time zone,
    ADD COLUMN "set3_fin_en" timestamp with time zone,
    ADD COLUMN "set4_inicio_en" timestamp with time zone,
    ADD COLUMN "set4_fin_en" timestamp with time zone,
    ADD COLUMN "set5_inicio_en" timestamp with time zone,
    ADD COLUMN "set5_fin_en" timestamp with time zone,
    ADD CONSTRAINT "liga_partidos_arbitro_inicia_id_fkey" FOREIGN KEY ("arbitro_inicia_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL,
    ADD CONSTRAINT "liga_partidos_arbitro_finaliza_id_fkey" FOREIGN KEY ("arbitro_finaliza_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL;

-- Correcciones de un partido ya finalizado («Corregir resultado»): quedan
-- anotadas en el acta, con quién y cuándo. `persona_id` queda a NULL si se da
-- de baja la persona, la anotación se conserva.
CREATE TABLE "public"."liga_partidos_correcciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "persona_id" "uuid",
    "creada_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_correcciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_partidos_correcciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_partidos_correcciones_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_partidos_correcciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL
);

CREATE INDEX "idx_liga_partidos_correcciones_partido_id" ON "public"."liga_partidos_correcciones" USING "btree" ("partido_id");
CREATE INDEX "idx_liga_partidos_correcciones_persona_id" ON "public"."liga_partidos_correcciones" USING "btree" ("persona_id") WHERE ("persona_id" IS NOT NULL);
CREATE INDEX "idx_liga_partidos_arbitro_inicia_id" ON "public"."liga_partidos" USING "btree" ("arbitro_inicia_id") WHERE ("arbitro_inicia_id" IS NOT NULL);
CREATE INDEX "idx_liga_partidos_arbitro_finaliza_id" ON "public"."liga_partidos" USING "btree" ("arbitro_finaliza_id") WHERE ("arbitro_finaliza_id" IS NOT NULL);

ALTER TABLE "public"."liga_partidos_correcciones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_correcciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_correcciones" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_partidos_correcciones" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_partidos_correcciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos_correcciones" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_partidos_correcciones";
ALTER TABLE "public"."liga_partidos"
    DROP COLUMN "inicio_en",
    DROP COLUMN "fin_en",
    DROP COLUMN "arbitro_inicia_id",
    DROP COLUMN "arbitro_finaliza_id",
    DROP COLUMN "set1_inicio_en",
    DROP COLUMN "set1_fin_en",
    DROP COLUMN "set2_inicio_en",
    DROP COLUMN "set2_fin_en",
    DROP COLUMN "set3_inicio_en",
    DROP COLUMN "set3_fin_en",
    DROP COLUMN "set4_inicio_en",
    DROP COLUMN "set4_fin_en",
    DROP COLUMN "set5_inicio_en",
    DROP COLUMN "set5_fin_en";
