-- Up Migration

-- Feature #546: convocatoria de partido. Es opcional: mientras
-- `partidos.convocatoria_generada_en` sea NULL no hay convocatoria y todo el
-- equipo puede responder a la asistencia, como hasta ahora. Una vez
-- generada, solo las deportistas con fila en `convocatorias_partido` pueden
-- responder; el resto ve el partido "Fuera de convocatoria".
--
-- La generan/editan el entrenador principal o el segundo del equipo
-- (lib/entrenador/convocatoriaPartido.ts) — no se puede anular, solo editar.
-- Al guardarla se borran las respuestas (`asistencias_evento`) de quien
-- queda fuera, en la misma transacción, desde código.

ALTER TABLE "public"."partidos"
    ADD COLUMN "convocatoria_generada_en" timestamp with time zone,
    ADD COLUMN "convocatoria_generada_por" "uuid";

ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_convocatoria_generada_por_fkey" FOREIGN KEY ("convocatoria_generada_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

-- `club_id` con el mismo patrón DEFAULT club_unico_id() que el resto de
-- tablas nuevas (techdebt #240). Las FK cascadean: borrar un partido (p. ej.
-- al borrar una competición) o una persona arrastra sus convocatorias.
CREATE TABLE "public"."convocatorias_partido" (
    "partido_id" "uuid" NOT NULL,
    "deportista_id" "uuid" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "convocatorias_partido_pkey" PRIMARY KEY ("partido_id", "deportista_id")
);

ALTER TABLE "public"."convocatorias_partido" OWNER TO "postgres";

ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_deportista_id_fkey" FOREIGN KEY ("deportista_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."convocatorias_partido"
    ADD CONSTRAINT "convocatorias_partido_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_convocatorias_partido_deportista_id" ON "public"."convocatorias_partido" USING "btree" ("deportista_id");

-- Mismo criterio que `asistencias_evento` (#431/#583): sin consumidor por
-- PostgREST, y la aplicación con acceso completo hasta tener RLS real — la
-- barrera de permisos está en código.
ALTER TABLE "public"."convocatorias_partido" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."convocatorias_partido"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."convocatorias_partido"
  TO "app_voleibol" USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."convocatorias_partido" TO "app_voleibol";

-- Down Migration

DROP TABLE "public"."convocatorias_partido";

ALTER TABLE "public"."partidos"
    DROP CONSTRAINT "partidos_convocatoria_generada_por_fkey",
    DROP COLUMN "convocatoria_generada_por",
    DROP COLUMN "convocatoria_generada_en";
