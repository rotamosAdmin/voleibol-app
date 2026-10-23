-- Up Migration

-- Techdebt #896: los índices parciales por `jornada_id` y `partido_id` de
-- `liga_arbitros_asignaciones` (feature #875) quedan cubiertos por los de sus
-- claves foráneas compuestas, `(jornada_id, edicion_id)` y
-- `(partido_id, edicion_id)` (migración 1794400000000): sirven igual para
-- buscar por la columna sola y para la comprobación de la FK.

DROP INDEX IF EXISTS "public"."idx_liga_arbitros_asignaciones_jornada_id";
DROP INDEX IF EXISTS "public"."idx_liga_arbitros_asignaciones_partido_id";

-- Down Migration

CREATE INDEX IF NOT EXISTS "idx_liga_arbitros_asignaciones_jornada_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("jornada_id") WHERE ("jornada_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "idx_liga_arbitros_asignaciones_partido_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("partido_id") WHERE ("partido_id" IS NOT NULL);
