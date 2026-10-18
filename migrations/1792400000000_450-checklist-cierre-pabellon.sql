-- Up Migration

-- Feature #450: checklist de cierre del pabellón. La checklist depende del
-- pabellón (no de la cancha) y la define el administrador. Al cerrar la
-- última actividad del día en un pabellón (entrenamiento o partido local), a
-- quien la cierra le sale la checklist; sin marcarla entera no se cierra.
CREATE TABLE "public"."pabellon_checklist_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "pabellon_id" "uuid" NOT NULL REFERENCES "public"."pabellones"("id") ON DELETE CASCADE,
    "texto" "text" NOT NULL,
    "requiere_foto" boolean DEFAULT false NOT NULL,
    "orden" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "pabellon_checklist_items_texto_longitud" CHECK (("char_length"(btrim("texto")) BETWEEN 1 AND 120))
);
CREATE INDEX "pabellon_checklist_items_pabellon_id_idx" ON "public"."pabellon_checklist_items" ("pabellon_id", "orden");

-- Un cierre por pabellón y día (fecha en Europe/Madrid). `pendiente` = hay
-- alguien (`asignado_a`) que debe completarla: porque se la han reasignado o
-- porque la última sesión se cerró sola (issue #32).
CREATE TABLE "public"."cierres_pabellon" (
    "id" "uuid" DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "pabellon_id" "uuid" NOT NULL REFERENCES "public"."pabellones"("id") ON DELETE CASCADE,
    "fecha" date NOT NULL,
    "asignado_a" "uuid" NOT NULL REFERENCES "public"."usuarios"("id"),
    "estado" "text" DEFAULT 'pendiente' NOT NULL,
    "completado_en" timestamp with time zone,
    "completado_por" "uuid" REFERENCES "public"."usuarios"("id"),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cierres_pabellon_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'completado'::"text"]))),
    CONSTRAINT "cierres_pabellon_completado_coherente" CHECK ((("estado" = 'pendiente') = ("completado_en" IS NULL))),
    CONSTRAINT "cierres_pabellon_un_cierre_por_dia" UNIQUE ("pabellon_id", "fecha")
);
CREATE INDEX "cierres_pabellon_asignado_pendiente_idx" ON "public"."cierres_pabellon" ("asignado_a") WHERE ("estado" = 'pendiente');

-- Lo marcado en cada cierre. `texto` y `requiere_foto` son una copia del
-- elemento en el momento del cierre: el histórico no cambia si el admin edita
-- o borra el elemento después. `foto_en` lo pone el servidor.
CREATE TABLE "public"."cierres_pabellon_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "cierre_id" "uuid" NOT NULL REFERENCES "public"."cierres_pabellon"("id") ON DELETE CASCADE,
    "item_id" "uuid" REFERENCES "public"."pabellon_checklist_items"("id") ON DELETE SET NULL,
    "texto" "text" NOT NULL,
    "requiere_foto" boolean NOT NULL,
    "orden" integer NOT NULL,
    "foto_ruta" "text",
    "foto_en" timestamp with time zone,
    CONSTRAINT "cierres_pabellon_items_foto_coherente" CHECK ((("foto_ruta" IS NULL) = ("foto_en" IS NULL)))
);
CREATE INDEX "cierres_pabellon_items_cierre_id_idx" ON "public"."cierres_pabellon_items" ("cierre_id");

-- Un partido se cierra para la federación (`estado = 'finalizado'`, lo pone
-- el resultado) y se cierra aparte para la gestión del material: este campo
-- lo rellena el botón «Finalizar partido» del entrenador.
ALTER TABLE "public"."partidos" ADD COLUMN "cierre_material_en" timestamp with time zone;

DO $$
DECLARE tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['pabellon_checklist_items', 'cierres_pabellon', 'cierres_pabellon_items'] LOOP
    EXECUTE format('ALTER TABLE "public".%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public".%I TO "app_voleibol" USING (true) WITH CHECK (true)', tabla);
    EXECUTE format('CREATE POLICY "Sin acceso vía PostgREST" ON "public".%I TO "authenticated", "anon" USING (false)', tabla);
    EXECUTE format('REVOKE ALL ON TABLE "public".%I FROM PUBLIC, "anon", "authenticated"', tabla);
    EXECUTE format('GRANT ALL ON TABLE "public".%I TO "service_role"', tabla);
    EXECUTE format('GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public".%I TO "app_voleibol"', tabla);
  END LOOP;
END $$;

-- Down Migration

ALTER TABLE "public"."partidos" DROP COLUMN "cierre_material_en";
DROP TABLE "public"."cierres_pabellon_items";
DROP TABLE "public"."cierres_pabellon";
DROP TABLE "public"."pabellon_checklist_items";
