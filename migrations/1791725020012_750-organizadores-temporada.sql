-- Up Migration

-- Feature #750 (épica #500): organizadores (proveedores de competición) que
-- usa cada temporada y, por temporada, los datos que cada uno necesita para
-- identificar al club (hoy en FMVB_CLUB_ID, RFEVB_CLUB_ID y RFEVB_GRUPOS_IDS;
-- que los adaptadores lean esta tabla en vez de las variables es la #751).
--
-- `configuracion`: objeto con las claves que declara el adaptador del
-- proveedor (`camposConfiguracion` de CompetitionProvider), p. ej.
-- {"clubId": "21"} o {"clubId": "9371", "gruposIds": ["226", "87"]}. En
-- jsonb para que un adaptador nuevo no obligue a migrar; la validación vive
-- en lib/temporadas/organizadoresTemporada.ts.
CREATE TABLE "public"."temporada_organizadores" (
    "temporada_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "configuracion" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "temporada_organizadores_pkey" PRIMARY KEY ("temporada_id", "proveedor_id"),
    CONSTRAINT "temporada_organizadores_configuracion_objeto" CHECK (("jsonb_typeof"("configuracion") = 'object'::"text")),
    CONSTRAINT "temporada_organizadores_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE,
    CONSTRAINT "temporada_organizadores_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT,
    CONSTRAINT "temporada_organizadores_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT
);

CREATE INDEX "idx_temporada_organizadores_proveedor_id" ON "public"."temporada_organizadores" USING "btree" ("proveedor_id");
CREATE INDEX "idx_temporada_organizadores_club_id" ON "public"."temporada_organizadores" USING "btree" ("club_id");

-- Mismo patrón que proveedores_competicion: solo la app (servidor), nunca PostgREST.
ALTER TABLE "public"."temporada_organizadores" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."temporada_organizadores" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."temporada_organizadores" TO "authenticated", "anon" USING (false);

REVOKE ALL ON TABLE "public"."temporada_organizadores" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."temporada_organizadores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."temporada_organizadores" TO "app_voleibol";

-- Descripción visible en el bloque «Organizadores» (no hay logos en BD).
ALTER TABLE "public"."proveedores_competicion" ADD COLUMN "descripcion" "text";
UPDATE "public"."proveedores_competicion" SET "descripcion" = 'Federación Madrileña de Voleibol' WHERE "code" = 'fmvb';
UPDATE "public"."proveedores_competicion" SET "descripcion" = 'Real Federación Española de Voleibol' WHERE "code" = 'rfevb';

-- Cada temporada existente habilita los organizadores que ya usan sus
-- competiciones. Configuración vacía: la migración no puede leer las
-- variables de entorno (la pantalla marca «Faltan datos»).
INSERT INTO "public"."temporada_organizadores" ("temporada_id", "proveedor_id", "club_id")
SELECT DISTINCT e."temporada_id", c."proveedor_id", t."club_id"
FROM "public"."competiciones" c
JOIN "public"."equipos" e ON e."id" = c."equipo_id"
JOIN "public"."temporadas" t ON t."id" = e."temporada_id"
ON CONFLICT DO NOTHING;

-- Down Migration

DROP TABLE "public"."temporada_organizadores";
ALTER TABLE "public"."proveedores_competicion" DROP COLUMN "descripcion";
