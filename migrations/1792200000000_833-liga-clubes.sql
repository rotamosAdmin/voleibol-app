-- Up Migration

-- Feature #833 (analysis #826): la liga como organizador que un club consulta
-- con un adaptador, igual que FMVB o RFEVB.
--
-- 1) Cada club que participa en una liga tiene un id propio dentro de ella
--    (`liga_clubes.id`, entero): es el «Id del club» que el club configura en
--    Temporadas › Organizadores para que `LigaAdapter` le devuelva solo sus
--    partidos. Un club de la liga se identifica por su nombre dentro del
--    proveedor (la liga); sus participantes (`liga_participantes`) cuelgan de él.
CREATE TABLE "public"."liga_clubes" (
    "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "nombre" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_clubes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_clubes_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_clubes_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_clubes_nombre_check" CHECK (("btrim"("nombre") <> ''::"text"))
);

CREATE UNIQUE INDEX "liga_clubes_proveedor_nombre_unico" ON "public"."liga_clubes" USING "btree" ("proveedor_id", "lower"("btrim"("nombre")));

ALTER TABLE "public"."liga_clubes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_clubes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_clubes" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."liga_clubes" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_clubes" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_clubes" TO "app_voleibol";

ALTER TABLE "public"."liga_participantes" ADD COLUMN "liga_club_id" integer;

-- Los participantes que ya existen: un club por (liga, nombre de club). El de
-- un equipo propio es el del club de la app.
INSERT INTO "public"."liga_clubes" ("proveedor_id", "nombre")
SELECT DISTINCT ON (ed."proveedor_id", lower(btrim(coalesce(c."nombre", pa."club_nombre"))))
       ed."proveedor_id", btrim(coalesce(c."nombre", pa."club_nombre"))
  FROM "public"."liga_participantes" pa
  JOIN "public"."liga_ediciones" ed ON ed."id" = pa."edicion_id"
  LEFT JOIN "public"."clubes" c ON c."id" = pa."club_id" AND pa."equipo_id" IS NOT NULL;

UPDATE "public"."liga_participantes" pa
   SET "liga_club_id" = (
       SELECT lc."id"
         FROM "public"."liga_ediciones" ed
         JOIN "public"."liga_clubes" lc ON lc."proveedor_id" = ed."proveedor_id"
        WHERE ed."id" = pa."edicion_id"
          AND lower(btrim(lc."nombre")) = lower(btrim(coalesce(
                (SELECT c."nombre" FROM "public"."clubes" c WHERE c."id" = pa."club_id" AND pa."equipo_id" IS NOT NULL),
                pa."club_nombre")))
   );

ALTER TABLE "public"."liga_participantes" ALTER COLUMN "liga_club_id" SET NOT NULL;
ALTER TABLE "public"."liga_participantes"
    ADD CONSTRAINT "liga_participantes_liga_club_id_fkey" FOREIGN KEY ("liga_club_id") REFERENCES "public"."liga_clubes"("id") ON DELETE RESTRICT;
CREATE INDEX "idx_liga_participantes_liga_club_id" ON "public"."liga_participantes" USING "btree" ("liga_club_id");

-- 2) Los partidos de un equipo del club llegan a `partidos` por sincronización
--    (`origen = 'sincronizado'`), como los de una federación: la liga ya no
--    crea su propia huella en el cuadrante. Se retira la de la #830.
DELETE FROM "public"."eventos" WHERE "liga_partido_id" IS NOT NULL;
DROP INDEX "public"."idx_eventos_liga_partido_id";
ALTER TABLE "public"."eventos" DROP CONSTRAINT "eventos_liga_partido_id_fkey";
ALTER TABLE "public"."eventos" DROP COLUMN "liga_partido_id";
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_origen_check";
ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text"])));

-- Down Migration

ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_origen_check";
ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text", 'liga'::"text"])));
ALTER TABLE "public"."eventos" ADD COLUMN "liga_partido_id" "uuid";
ALTER TABLE "public"."eventos"
    ADD CONSTRAINT "eventos_liga_partido_id_fkey" FOREIGN KEY ("liga_partido_id") REFERENCES "public"."liga_partidos"("id") ON DELETE CASCADE;
CREATE INDEX "idx_eventos_liga_partido_id" ON "public"."eventos" USING "btree" ("liga_partido_id") WHERE ("liga_partido_id" IS NOT NULL);
DROP INDEX "public"."idx_liga_participantes_liga_club_id";
ALTER TABLE "public"."liga_participantes" DROP CONSTRAINT "liga_participantes_liga_club_id_fkey";
ALTER TABLE "public"."liga_participantes" DROP COLUMN "liga_club_id";
DROP TABLE "public"."liga_clubes";
