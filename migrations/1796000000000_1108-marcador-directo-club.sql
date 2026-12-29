-- Up Migration

-- Feature #1108: cada club decide si usa el marcador en directo
-- (Ajustes › General). Desactivado de entrada.
ALTER TABLE "public"."clubes"
  ADD COLUMN "marcador_directo" boolean DEFAULT false NOT NULL;

-- Down Migration

ALTER TABLE "public"."clubes"
  DROP COLUMN "marcador_directo";
