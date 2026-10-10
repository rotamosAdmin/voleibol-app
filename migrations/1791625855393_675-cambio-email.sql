-- Up Migration

-- Feature #675 (épica #669 · Ajustes › Administrador): cambio verificado del
-- email de acceso propio. El email nuevo no se aplica a `usuarios` hasta que
-- se confirma desde el enlace enviado a esa dirección: mientras tanto vive en
-- el token (`email_nuevo`), que solo lo lleva el tipo `cambio_email`.
ALTER TABLE "public"."tokens_credencial"
  DROP CONSTRAINT "tokens_credencial_tipo_check",
  ADD CONSTRAINT "tokens_credencial_tipo_check"
    CHECK ("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text"])),
  ADD COLUMN "email_nuevo" "text",
  ADD CONSTRAINT "tokens_credencial_email_nuevo_chk"
    CHECK (("tipo" = 'cambio_email') = ("email_nuevo" IS NOT NULL));

-- Down Migration

DELETE FROM "public"."tokens_credencial" WHERE "tipo" = 'cambio_email';

ALTER TABLE "public"."tokens_credencial"
  DROP CONSTRAINT "tokens_credencial_email_nuevo_chk",
  DROP COLUMN "email_nuevo",
  DROP CONSTRAINT "tokens_credencial_tipo_check",
  ADD CONSTRAINT "tokens_credencial_tipo_check"
    CHECK ("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text"]));
