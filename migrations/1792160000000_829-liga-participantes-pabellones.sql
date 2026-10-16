-- Up Migration

-- Feature #829 (analysis #826): con quién y dónde se juega una edición de
-- liga. Ambas tablas cuelgan de `liga_ediciones` (se borran con ella) y,
-- como ella, solo las toca la app (servidor), nunca PostgREST.

-- Participantes: un equipo propio de la temporada de la edición (`equipo_id`;
-- nombre y club se leen de `equipos`/`clubes`) o uno externo (`nombre` y
-- `club_nombre`, obligatorios los dos: el club sirve al generador de jornadas
-- de la #830 para preferir cruces entre clubes distintos). Que el equipo
-- propio sea de la temporada de la edición no cabe en un CHECK: lo valida
-- lib/ligas/participantesLiga.ts.
CREATE TABLE "public"."liga_participantes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "equipo_id" "uuid",
    "nombre" "text",
    "club_nombre" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_participantes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_participantes_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_participantes_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE,
    -- RESTRICT: un equipo con partidos de liga no se borra en silencio.
    CONSTRAINT "liga_participantes_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_participantes_propio_o_externo_check" CHECK (
        (("equipo_id" IS NOT NULL) AND ("nombre" IS NULL) AND ("club_nombre" IS NULL))
        OR (("equipo_id" IS NULL) AND ("nombre" IS NOT NULL) AND ("club_nombre" IS NOT NULL)
            AND ("btrim"("nombre") <> '') AND ("btrim"("club_nombre") <> ''))
    )
);

CREATE UNIQUE INDEX "liga_participantes_edicion_equipo_key" ON "public"."liga_participantes" USING "btree" ("edicion_id", "equipo_id") WHERE ("equipo_id" IS NOT NULL);
CREATE UNIQUE INDEX "liga_participantes_edicion_nombre_key" ON "public"."liga_participantes" USING "btree" ("edicion_id", "lower"("nombre")) WHERE ("equipo_id" IS NULL);
CREATE INDEX "idx_liga_participantes_edicion_id" ON "public"."liga_participantes" USING "btree" ("edicion_id");
CREATE INDEX "idx_liga_participantes_equipo_id" ON "public"."liga_participantes" USING "btree" ("equipo_id") WHERE ("equipo_id" IS NOT NULL);

-- Pabellones de la liga: uno del club (`pabellon_id` y sus canchas reales; el
-- nombre y la dirección se leen en vivo de `pabellones`) o uno externo que
-- existe solo dentro de la liga (nombre, dirección y el nombre de sus dos
-- canchas): no es una fila de `pabellones`, así que no aparece en
-- Administración › Pabellones ni en el cuadrante. En el del club, la segunda
-- cancha es opcional (hay pabellones de pista única).
CREATE TABLE "public"."liga_pabellones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_1_id" "uuid",
    "cancha_2_id" "uuid",
    "nombre" "text",
    "direccion" "text",
    "cancha_1_nombre" "text",
    "cancha_2_nombre" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_pabellones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_pabellones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_pabellones_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_pabellones_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_pabellones_cancha_1_id_fkey" FOREIGN KEY ("cancha_1_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_pabellones_cancha_2_id_fkey" FOREIGN KEY ("cancha_2_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_pabellones_canchas_distintas_check" CHECK (("cancha_2_id" IS NULL) OR ("cancha_1_id" <> "cancha_2_id")),
    CONSTRAINT "liga_pabellones_del_club_o_externo_check" CHECK (
        (("pabellon_id" IS NOT NULL) AND ("cancha_1_id" IS NOT NULL)
            AND ("nombre" IS NULL) AND ("direccion" IS NULL) AND ("cancha_1_nombre" IS NULL) AND ("cancha_2_nombre" IS NULL))
        OR (("pabellon_id" IS NULL) AND ("cancha_1_id" IS NULL) AND ("cancha_2_id" IS NULL)
            AND ("nombre" IS NOT NULL) AND ("btrim"("nombre") <> '')
            AND ("direccion" IS NOT NULL) AND ("btrim"("direccion") <> '')
            AND ("cancha_1_nombre" IS NOT NULL) AND ("btrim"("cancha_1_nombre") <> '')
            AND ("cancha_2_nombre" IS NOT NULL) AND ("btrim"("cancha_2_nombre") <> ''))
    )
);

CREATE UNIQUE INDEX "liga_pabellones_edicion_pabellon_key" ON "public"."liga_pabellones" USING "btree" ("edicion_id", "pabellon_id") WHERE ("pabellon_id" IS NOT NULL);
CREATE UNIQUE INDEX "liga_pabellones_edicion_nombre_key" ON "public"."liga_pabellones" USING "btree" ("edicion_id", "lower"("nombre")) WHERE ("pabellon_id" IS NULL);
CREATE INDEX "idx_liga_pabellones_edicion_id" ON "public"."liga_pabellones" USING "btree" ("edicion_id");
CREATE INDEX "idx_liga_pabellones_pabellon_id" ON "public"."liga_pabellones" USING "btree" ("pabellon_id") WHERE ("pabellon_id" IS NOT NULL);

-- Mismo patrón que liga_ediciones: solo la app (servidor); quién escribe lo
-- decide `gestionarDeportivo` en las Server Actions (app/admin/ligas/actions.ts).
ALTER TABLE "public"."liga_participantes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_participantes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_participantes" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_participantes" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_participantes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_participantes" TO "app_voleibol";

ALTER TABLE "public"."liga_pabellones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_pabellones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_pabellones" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_pabellones" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_pabellones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_pabellones" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_pabellones";
DROP TABLE "public"."liga_participantes";
