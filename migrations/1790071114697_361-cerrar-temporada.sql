-- Up Migration

-- Issue #361 (sub-issue de la #356): "histórico inmutable" para temporadas
-- pasadas. `temporadas.activa` significa "es la temporada por defecto para
-- las altas nuevas" (índice único `temporadas_una_activa_por_club`,
-- `temporada_activa_id()`) — un concepto distinto de "se puede seguir
-- editando", así que no se reutiliza para esto (nota de diseño evolutivo de
-- la issue #263 en docs/CURRENT_STATE.md). Mismo patrón de columnas de
-- auditoría de cierre que `pabellones`/`canchas` (migración
-- disponibilidad-pabellones-canchas, issue #258).
ALTER TABLE "public"."temporadas" ADD COLUMN "cerrada" boolean DEFAULT false NOT NULL;
ALTER TABLE "public"."temporadas" ADD COLUMN "cerrada_en" timestamp with time zone;
ALTER TABLE "public"."temporadas" ADD COLUMN "cerrada_por" "uuid";

ALTER TABLE "public"."temporadas"
    ADD CONSTRAINT "temporadas_cerrada_por_fkey" FOREIGN KEY ("cerrada_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

-- Sin acción de "reabrir" en la UI (issue #361: "no reversible desde la
-- UI") — a diferencia de pabellones/canchas, así que no hace falta el mismo
-- cuidado de dejar rastro limpio al volver atrás; aun así se exige
-- consistencia de las columnas de auditoría.
ALTER TABLE "public"."temporadas"
    ADD CONSTRAINT "temporadas_cerrada_con_auditoria" CHECK ((("cerrada" = false AND "cerrada_en" IS NULL AND "cerrada_por" IS NULL) OR "cerrada" = true));

-- Down Migration

ALTER TABLE "public"."temporadas" DROP CONSTRAINT "temporadas_cerrada_con_auditoria";
ALTER TABLE "public"."temporadas" DROP CONSTRAINT "temporadas_cerrada_por_fkey";

ALTER TABLE "public"."temporadas" DROP COLUMN "cerrada";
ALTER TABLE "public"."temporadas" DROP COLUMN "cerrada_en";
ALTER TABLE "public"."temporadas" DROP COLUMN "cerrada_por";
