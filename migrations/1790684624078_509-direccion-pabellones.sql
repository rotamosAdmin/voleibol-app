-- Up Migration

-- Issue #509: un pabellón que sea sede de partidos oficiales necesita
-- dirección postal obligatoria (para el botón "Cómo llegar",
-- lib/mapas/enlaceComoLlegar.ts, issues #435/#438) — antes la dirección
-- era siempre opcional. `proveedor_direccion_id`/`pabellon_externo_id`
-- guardan de qué proveedor de competiciones (FMVB/RFEVB) y qué pabellón de
-- su catálogo viene la dirección actual, cuando se ha importado desde ahí
-- en vez de escribirse a mano — vínculo persistente para poder
-- re-sincronizar más adelante sin repetir la búsqueda.
ALTER TABLE "public"."pabellones" ADD COLUMN "sede_partidos" boolean NOT NULL DEFAULT false;
ALTER TABLE "public"."pabellones" ADD COLUMN "proveedor_direccion_id" "uuid";
ALTER TABLE "public"."pabellones" ADD COLUMN "pabellon_externo_id" "text";

ALTER TABLE "public"."pabellones"
    ADD CONSTRAINT "pabellones_proveedor_direccion_id_fkey"
    FOREIGN KEY ("proveedor_direccion_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE SET NULL;

-- Mismo patrón que "pabellones_disponible_sin_cierre" (migración baseline):
-- la regla vive también en BD, no solo en la validación del server action.
ALTER TABLE "public"."pabellones"
    ADD CONSTRAINT "pabellones_sede_partidos_requiere_direccion"
    CHECK ((("sede_partidos" = false) OR ("direccion" IS NOT NULL)));

-- Down Migration

ALTER TABLE "public"."pabellones" DROP CONSTRAINT "pabellones_sede_partidos_requiere_direccion";
ALTER TABLE "public"."pabellones" DROP CONSTRAINT "pabellones_proveedor_direccion_id_fkey";
ALTER TABLE "public"."pabellones" DROP COLUMN "pabellon_externo_id";
ALTER TABLE "public"."pabellones" DROP COLUMN "proveedor_direccion_id";
ALTER TABLE "public"."pabellones" DROP COLUMN "sede_partidos";
