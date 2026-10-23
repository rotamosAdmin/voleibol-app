-- Up Migration

-- Techdebt #896: dos claves foráneas que solo tenían un índice parcial con
-- otra condición (`origen_balones IS NOT NULL`, `jornada_id IS NOT NULL`…),
-- que no sirve para buscar por la columna sola. `incidencias.sesion_id` cae
-- en cascada al borrar sesiones; por `liga_arbitros_asignaciones.persona_id`
-- se buscan las asignaciones de un árbitro. Criterio en docs/DATABASE.md
-- §«Índices de las claves foráneas».

CREATE INDEX IF NOT EXISTS "idx_incidencias_sesion_id" ON "public"."incidencias" USING "btree" ("sesion_id");
CREATE INDEX IF NOT EXISTS "idx_liga_arbitros_asignaciones_persona_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("persona_id");

-- Down Migration

DROP INDEX IF EXISTS "public"."idx_incidencias_sesion_id";
DROP INDEX IF EXISTS "public"."idx_liga_arbitros_asignaciones_persona_id";
