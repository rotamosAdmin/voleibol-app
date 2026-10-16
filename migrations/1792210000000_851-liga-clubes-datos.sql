-- Up Migration

-- Feature #851: los clubs de una liga se administran en la pestaña «Clubs
-- participantes» de la edición. El escudo es del club (todos sus equipos lo
-- comparten) y lleva datos de contacto, todos opcionales.
ALTER TABLE "public"."liga_clubes"
    ADD COLUMN "escudo_url" "text",
    ADD COLUMN "contacto_persona" "text",
    ADD COLUMN "contacto_email" "text",
    ADD COLUMN "contacto_notas" "text";

-- Down Migration

ALTER TABLE "public"."liga_clubes"
    DROP COLUMN "escudo_url",
    DROP COLUMN "contacto_persona",
    DROP COLUMN "contacto_email",
    DROP COLUMN "contacto_notas";
