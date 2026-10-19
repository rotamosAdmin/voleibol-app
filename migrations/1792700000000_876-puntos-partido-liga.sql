-- Up Migration

-- Feature #876 (épica #871): evolución de los puntos de un set en el acta. Si
-- el árbitro anota punto a punto (+/−), cada toque queda como una fila con el
-- marcador resultante y su hora (la pone el servidor); si escribe los puntos
-- a mano queda una fila `manual` con el valor escrito, y sin filas el acta
-- solo refleja el contaje final del set (`liga_partidos.setN_local/visitante`).
-- Como el resto de tablas de la liga, solo la toca la app (servidor), nunca
-- PostgREST. No guarda datos personales: forma parte del acta del partido.

CREATE TABLE "public"."liga_partidos_puntos" (
    "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "set_numero" smallint NOT NULL,
    "tipo" "text" NOT NULL,
    "puntos_local" smallint NOT NULL,
    "puntos_visitante" smallint NOT NULL,
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_puntos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_partidos_puntos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_partidos_puntos_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_partidos_puntos_set_numero_check" CHECK (("set_numero" >= 1) AND ("set_numero" <= 5)),
    CONSTRAINT "liga_partidos_puntos_tipo_check" CHECK (("tipo" = ANY (ARRAY['punto'::"text", 'correccion'::"text", 'manual'::"text"])))
);

CREATE INDEX "idx_liga_partidos_puntos_partido_set" ON "public"."liga_partidos_puntos" USING "btree" ("partido_id", "set_numero", "id");

ALTER TABLE "public"."liga_partidos_puntos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_puntos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos_puntos" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_partidos_puntos" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_partidos_puntos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos_puntos" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_partidos_puntos";
