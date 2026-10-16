-- Up Migration

-- Feature #832 (analysis #826): sorteos de la clasificación de una edición de
-- liga. Cuando un empate no lo resuelve ningún criterio (ni el enfrentamiento
-- directo), el organizador fija a mano el orden de los empatados. Se guarda
-- el orden (`orden`: ids de `liga_participantes`, de primero a último) y se
-- aplica solo mientras persista exactamente ese mismo empate
-- (lib/ligas/clasificacion.ts): si el empate cambia, el sorteo queda sin
-- efecto, no se borra. Un id de un participante que ya no está no casa con
-- ningún empate, así que tampoco estorba. Solo la app (servidor) lo toca;
-- quién escribe lo decide `gestionarDeportivo` en las Server Actions.
CREATE TABLE "public"."liga_sorteos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "orden" "uuid"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_sorteos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_sorteos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_sorteos_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_sorteos_orden_check" CHECK (("cardinality"("orden") >= 2))
);

CREATE INDEX "idx_liga_sorteos_edicion_id" ON "public"."liga_sorteos" USING "btree" ("edicion_id");

ALTER TABLE "public"."liga_sorteos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_sorteos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_sorteos" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_sorteos" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_sorteos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_sorteos" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_sorteos";
