-- Up Migration

-- Feature #828 (analysis #826): una liga organizada por el propio club
-- (Torneos y Ligas) es un proveedor de competición más, como FMVB o RFEVB:
-- una fila de `proveedores_competicion` con `tipo`/`adaptador` = 'liga'. El
-- adaptador real (LigaAdapter) llega en la #833; hasta entonces
-- `construirAdaptador` rechaza 'liga' y no se puede enlazar una competición.
ALTER TABLE "public"."proveedores_competicion" DROP CONSTRAINT "proveedores_competicion_tipo_check";
ALTER TABLE "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text", 'liga'::"text"])));

ALTER TABLE "public"."proveedores_competicion" DROP CONSTRAINT "proveedores_competicion_adaptador_check";
ALTER TABLE "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text", 'liga'::"text"])));

-- Logo del organizador. FMVB y RFEVB siguen con el suyo estático por
-- adaptador (#762, `escudoOrganizador`); una liga lo sube el admin al bucket
-- `club` (lib/imagenesClub.ts) y lo puede cambiar, así que va en la fila.
ALTER TABLE "public"."proveedores_competicion" ADD COLUMN "logo_url" "text";

-- Edición de una liga en una temporada: sus reglas de juego. El formato es
-- solo ida (cada cruce se juega como mucho una vez): constante en código, no
-- columna; ida y vuelta es la fase II (#238). Participantes, pabellones,
-- jornadas y clasificación de la edición llegan en #829-#832.
CREATE TABLE "public"."liga_ediciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "temporada_id" "uuid" NOT NULL,
    "sets_partido" integer DEFAULT 3 NOT NULL,
    "puntos_set" integer DEFAULT 25 NOT NULL,
    "puntos_set_decisivo" integer DEFAULT 15 NOT NULL,
    "diferencia_minima" integer DEFAULT 2 NOT NULL,
    "duracion_partido_min" integer DEFAULT 60 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "liga_ediciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liga_ediciones_proveedor_temporada_key" UNIQUE ("proveedor_id", "temporada_id"),
    CONSTRAINT "liga_ediciones_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "liga_ediciones_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_ediciones_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE,
    CONSTRAINT "liga_ediciones_sets_partido_check" CHECK (("sets_partido" = ANY (ARRAY[1, 3, 5]))),
    CONSTRAINT "liga_ediciones_puntos_set_check" CHECK (("puntos_set" BETWEEN 1 AND 99)),
    CONSTRAINT "liga_ediciones_puntos_set_decisivo_check" CHECK (("puntos_set_decisivo" BETWEEN 1 AND 99)),
    CONSTRAINT "liga_ediciones_diferencia_minima_check" CHECK (("diferencia_minima" BETWEEN 1 AND 10)),
    CONSTRAINT "liga_ediciones_duracion_partido_check" CHECK (("duracion_partido_min" BETWEEN 10 AND 300))
);

CREATE INDEX "idx_liga_ediciones_temporada_id" ON "public"."liga_ediciones" USING "btree" ("temporada_id");
CREATE INDEX "idx_liga_ediciones_club_id" ON "public"."liga_ediciones" USING "btree" ("club_id");

-- Mismo patrón que temporada_organizadores: solo la app (servidor), nunca
-- PostgREST. Quién escribe lo decide `gestionarDeportivo` en las Server
-- Actions (app/admin/ligas/actions.ts).
ALTER TABLE "public"."liga_ediciones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_ediciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."liga_ediciones" TO "authenticated", "anon" USING (false);

REVOKE ALL ON TABLE "public"."liga_ediciones" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."liga_ediciones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."liga_ediciones" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."liga_ediciones";

-- Las ligas creadas desaparecen con su fila; los logotipos subidos quedan en
-- el bucket `club` y se borran a mano si hace falta.
DELETE FROM "public"."proveedores_competicion" WHERE "tipo" = 'liga';
ALTER TABLE "public"."proveedores_competicion" DROP COLUMN "logo_url";

ALTER TABLE "public"."proveedores_competicion" DROP CONSTRAINT "proveedores_competicion_adaptador_check";
ALTER TABLE "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text"])));

ALTER TABLE "public"."proveedores_competicion" DROP CONSTRAINT "proveedores_competicion_tipo_check";
ALTER TABLE "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text"])));
