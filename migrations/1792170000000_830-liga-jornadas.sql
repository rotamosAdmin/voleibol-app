-- Up Migration

-- Feature #830 (analysis #826): jornadas de una edición de liga y sus
-- partidos. Como el resto de tablas de la liga, solo las toca la app
-- (servidor), nunca PostgREST; quién escribe lo decide `gestionarDeportivo`
-- en las Server Actions (app/admin/ligas/actions.ts).

-- Jornada: fecha, pabellón de la liga (#829) donde se juega y reglas de
-- reparto. `numero` lo asigna la app (consecutivo por edición). La hora de
-- inicio es la del primer partido; los demás siguen cada `duracion_min`.
CREATE TABLE "public"."liga_jornadas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "numero" integer NOT NULL,
    "fecha" date NOT NULL,
    "liga_pabellon_id" "uuid" NOT NULL,
    "partidos_por_equipo" integer NOT NULL,
    "hora_inicio" time without time zone NOT NULL,
    "duracion_min" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_jornadas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_jornadas_id_edicion_key" UNIQUE ("id", "edicion_id"),
    CONSTRAINT "liga_jornadas_edicion_numero_key" UNIQUE ("edicion_id", "numero"),
    CONSTRAINT "liga_jornadas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_jornadas_edicion_id_fkey" FOREIGN KEY ("edicion_id") REFERENCES "public"."liga_ediciones"("id") ON DELETE CASCADE,
    -- Sin ON DELETE (NO ACTION, se comprueba al final de la sentencia): un
    -- pabellón con jornadas no se quita de la liga en silencio, pero borrar la
    -- edición entera (que arrastra pabellones y jornadas a la vez) sí funciona.
    CONSTRAINT "liga_jornadas_liga_pabellon_id_fkey" FOREIGN KEY ("liga_pabellon_id") REFERENCES "public"."liga_pabellones"("id"),
    CONSTRAINT "liga_jornadas_partidos_por_equipo_check" CHECK (("partidos_por_equipo" >= 1) AND ("partidos_por_equipo" <= 6)),
    CONSTRAINT "liga_jornadas_duracion_min_check" CHECK (("duracion_min" >= 10) AND ("duracion_min" <= 300))
);

CREATE INDEX "idx_liga_jornadas_edicion_id" ON "public"."liga_jornadas" USING "btree" ("edicion_id");
CREATE INDEX "idx_liga_jornadas_liga_pabellon_id" ON "public"."liga_jornadas" USING "btree" ("liga_pabellon_id");

-- Equipos que juegan la jornada (los fija el organizador). Si un participante
-- se quita de la liga solo cuando no tiene partidos, su fila aquí se va con él.
CREATE TABLE "public"."liga_jornada_equipos" (
    "jornada_id" "uuid" NOT NULL,
    "participante_id" "uuid" NOT NULL,
    CONSTRAINT "liga_jornada_equipos_pkey" PRIMARY KEY ("jornada_id", "participante_id"),
    CONSTRAINT "liga_jornada_equipos_jornada_id_fkey" FOREIGN KEY ("jornada_id") REFERENCES "public"."liga_jornadas"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_jornada_equipos_participante_id_fkey" FOREIGN KEY ("participante_id") REFERENCES "public"."liga_participantes"("id") ON DELETE CASCADE
);

CREATE INDEX "idx_liga_jornada_equipos_participante_id" ON "public"."liga_jornada_equipos" USING "btree" ("participante_id");

-- Partido de la jornada. `local`/`visitante` son nominales (en la liga todos
-- juegan en el mismo pabellón); `cancha` es 1 o 2 y `franja` el orden en el
-- día (0 = primer partido). `edicion_id` se repite aquí para garantizar con
-- índices que un cruce solo se programa una vez por edición (solo ida) y,
-- con la FK compuesta, que jornada y partido son de la misma edición. Que los
-- participantes sean de esa edición y que un equipo no juegue en las dos
-- canchas a la vez lo valida lib/ligas/jornadasLiga.ts. Los resultados
-- (sets) llegan con la #831.
CREATE TABLE "public"."liga_partidos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "edicion_id" "uuid" NOT NULL,
    "jornada_id" "uuid" NOT NULL,
    "local_id" "uuid" NOT NULL,
    "visitante_id" "uuid" NOT NULL,
    "cancha" smallint NOT NULL,
    "franja" smallint NOT NULL,
    "fecha_hora" timestamp with time zone NOT NULL,
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_partidos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_partidos_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_partidos_jornada_edicion_fkey" FOREIGN KEY ("jornada_id", "edicion_id") REFERENCES "public"."liga_jornadas"("id", "edicion_id") ON DELETE CASCADE,
    -- Sin ON DELETE (NO ACTION): un participante con partidos no se quita de la
    -- liga en silencio, pero borrar la edición entera sí funciona.
    CONSTRAINT "liga_partidos_local_id_fkey" FOREIGN KEY ("local_id") REFERENCES "public"."liga_participantes"("id"),
    CONSTRAINT "liga_partidos_visitante_id_fkey" FOREIGN KEY ("visitante_id") REFERENCES "public"."liga_participantes"("id"),
    CONSTRAINT "liga_partidos_distintos_check" CHECK (("local_id" <> "visitante_id")),
    CONSTRAINT "liga_partidos_cancha_check" CHECK (("cancha" = ANY (ARRAY[1, 2]))),
    CONSTRAINT "liga_partidos_franja_check" CHECK (("franja" >= 0)),
    CONSTRAINT "liga_partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'finalizado'::"text", 'cancelado'::"text"])))
);

-- Un cruce (A-B o B-A) una sola vez por edición, salvo que esté cancelado.
CREATE UNIQUE INDEX "liga_partidos_edicion_cruce_key" ON "public"."liga_partidos" USING "btree" (
    "edicion_id",
    LEAST("local_id"::"text", "visitante_id"::"text"),
    GREATEST("local_id"::"text", "visitante_id"::"text")
) WHERE ("estado" <> 'cancelado');
-- Una cancha y una franja, un solo partido.
CREATE UNIQUE INDEX "liga_partidos_jornada_franja_cancha_key" ON "public"."liga_partidos" USING "btree" ("jornada_id", "franja", "cancha") WHERE ("estado" <> 'cancelado');
CREATE INDEX "idx_liga_partidos_edicion_id" ON "public"."liga_partidos" USING "btree" ("edicion_id");
CREATE INDEX "idx_liga_partidos_jornada_id" ON "public"."liga_partidos" USING "btree" ("jornada_id");
CREATE INDEX "idx_liga_partidos_local_id" ON "public"."liga_partidos" USING "btree" ("local_id");
CREATE INDEX "idx_liga_partidos_visitante_id" ON "public"."liga_partidos" USING "btree" ("visitante_id");

-- Cuadrante: un partido de liga en un pabellón del club con un equipo propio
-- se materializa como `eventos` + `partidos` (`partidos.origen = 'liga'`), así
-- el cuadrante y la detección de conflictos lo ven como cualquier partido
-- local. `eventos.liga_partido_id` los enlaza: al borrar el partido de liga
-- (o su jornada o edición) se borran su evento y su partido en cascada.
ALTER TABLE "public"."eventos" ADD COLUMN "liga_partido_id" "uuid";
ALTER TABLE "public"."eventos"
    ADD CONSTRAINT "eventos_liga_partido_id_fkey" FOREIGN KEY ("liga_partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE;
CREATE INDEX "idx_eventos_liga_partido_id" ON "public"."eventos" USING "btree" ("liga_partido_id") WHERE ("liga_partido_id" IS NOT NULL);

ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_origen_check";
ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text", 'liga'::"text"])));

ALTER TABLE "public"."liga_jornadas" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornadas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_jornadas" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_jornadas" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_jornadas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_jornadas" TO "app_voleibol";

ALTER TABLE "public"."liga_jornada_equipos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornada_equipos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_jornada_equipos" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_jornada_equipos" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_jornada_equipos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_jornada_equipos" TO "app_voleibol";

ALTER TABLE "public"."liga_partidos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_partidos" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_partidos" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_partidos" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_partidos" TO "app_voleibol";

-- Down Migration

DELETE FROM "public"."eventos" WHERE "liga_partido_id" IS NOT NULL;
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_origen_check";
ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text"])));
DROP INDEX "public"."idx_eventos_liga_partido_id";
ALTER TABLE "public"."eventos" DROP CONSTRAINT "eventos_liga_partido_id_fkey";
ALTER TABLE "public"."eventos" DROP COLUMN "liga_partido_id";
DROP TABLE "public"."liga_partidos";
DROP TABLE "public"."liga_jornada_equipos";
DROP TABLE "public"."liga_jornadas";
