-- Up Migration

-- Sub-issue 120.4 (issue #180): la invitación de entrenadores deja de pasar
-- por Supabase Auth (que garantizaba email único en auth.users) e inserta
-- directamente en perfiles. Sin esta garantía, dos invitaciones con el mismo
-- email (distinta capitalización incluida, de ahí lower()) dejarían una fila
-- inalcanzable para el login (`select ... where email ilike $1 limit 1`).

CREATE UNIQUE INDEX "perfiles_email_unico" ON "public"."perfiles" (lower("email"));

-- Down Migration

DROP INDEX "public"."perfiles_email_unico";
